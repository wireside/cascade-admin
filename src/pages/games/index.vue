<template>
	<div class="d-flex flex-column ga-4">
		<games-toolbar
			v-model:expanded="groupsExpanded"
			:groups="displayedGroups"
			:selected-games="selectedGames"
			@create-game="addGame"
			@create-group="groupDialogs?.openGroup()"
			@move-games="groupDialogs?.openMove()"
		/>

		<div class="games-page__groups d-flex flex-column ga-2">
			<div
				v-for="group in displayedGroups"
				:key="group.id"
				:class="{
					'games-page__group--drop-before': dragOverGroupId === group.id && groupDropPosition === 'before',
					'games-page__group--drop-after': dragOverGroupId === group.id && groupDropPosition === 'after',
				}"
				class="games-page__group position-relative"
				@dragover.prevent="onGroupDragOver($event, group)"
				@dragleave="onGroupDragLeave($event, group)"
				@drop.prevent="dropGroup(group)"
			>
				<games-group
					:group="group"
					:expanded="groupsExpanded"
					:selected-games="selectedGames"
					:loading="catalog.state.loading"
					@select-game="selectGame"
					@delete-selected="removeSelected"
					@reorder-games="reorderGames"
					@group-drag-start="startGroupDrag"
					@group-drag-end="endGroupDrag"
					@edit-group="groupDialogs?.openGroup($event)"
				/>
			</div>
		</div>
		<v-alert v-if="showSoftwareError(catalog.state.error || catalog.state.loadMoreError)" type="error" variant="tonal" density="compact">
			{{ t(catalog.state.error || catalog.state.loadMoreError) }}
		</v-alert>
		<v-progress-linear v-if="catalog.state.loading" indeterminate />
		<v-alert v-if="showSoftwareError(groupsLoadError)" type="error" variant="tonal" density="compact">
			{{ t(groupsLoadError) }}
			<v-btn variant="text" :loading="loadingGroups" @click="loadGroups">{{ t('software.actions.retry') }}</v-btn>
		</v-alert>
		<v-btn v-if="catalog.state.page < catalog.state.pages" variant="text"
			:loading="catalog.state.loadingMore" :disabled="catalog.state.loading || catalog.state.deleting" @click="catalog.loadMore()">{{ t('software.loadMore') }}</v-btn>
		<software-group-dialogs ref="groupDialogs" v-model="savedGroups" :selected="selectedGames"
			@saved="reloadGroupsIfNeeded" @moved="applyMove" />
		<v-dialog :model-value="Boolean(catalog.state.deleteTarget)" :persistent="catalog.state.deleting" max-width="440"
			@update:model-value="!$event && catalog.cancelDelete()">
			<v-card color="menu" :title="t('software.actions.delete')">
				<v-card-text>
					{{ catalog.state.deleteTargets.length > 1
						? t('software.deleteManyDescription', { count: catalog.state.deleteTargets.length })
						: t('software.deleteDescription', { name: catalog.state.deleteTarget?.name }) }}
					<v-alert v-if="catalog.state.deleteError" type="error" variant="tonal">{{ t(catalog.state.deleteError) }}</v-alert>
				</v-card-text>
				<v-card-actions>
					<v-spacer />
					<v-btn :disabled="catalog.state.deleting" @click="catalog.cancelDelete()">{{ t('software.actions.cancel') }}</v-btn>
					<v-btn color="error" :loading="catalog.state.deleting" @click="removeConfirmed">{{ t('software.actions.delete') }}</v-btn>
				</v-card-actions>
			</v-card>
		</v-dialog>
	</div>
</template>

<script setup>
	import { useCentralRecovery } from "@/composables/useCentralRecovery";
	import { computed, onMounted, onBeforeUnmount, ref, watch } from "vue";
	import { useI18n } from "vue-i18n";
	import SoftwareGroupDialogs from "@/components/software/SoftwareGroupDialogs.vue";
	import { softwareApi, softwareError, showSoftwareError } from "@/api/software";
	import { createSoftwareCatalogModel } from "@/composables/useSoftwareCatalog";
	import { useGroupedOrder } from "@/composables/useGroupedOrder";
	import { defaultGameGroup, groupGames } from "@/helpers/gameGroups";

	const { t } = useI18n();
	const catalog = createSoftwareCatalogModel(undefined, 1);
	const groupsExpanded = ref(true);
	const selectedGames = ref([]);
	const savedGroups = ref([]), loadingGroups = ref(true), groupsLoadError = ref("");
	const groupDialogs = ref(null);
	const hasDraft = ref(false);
	const { displayedGroups, replaceGroups, dragOverGroupId, groupDropPosition, reorderItems, moveGroupToStart, startGroupDrag,
		onGroupDragOver, onGroupDragLeave, dropGroup, endGroupDrag } = useGroupedOrder({
		storageKey: "cascade-central-game-groups-order", initialGroups: [], itemsKey: "games", groupHeaderSelector: ".games-group__header",
	});
	const defaultGroupName = computed(() => t("software.gameGroups.other"));
	const groups = computed(() => groupGames(
		hasDraft.value ? [...catalog.state.items, { id: "new", name: t("software.gameGroups.newGame"), draft: true }] : catalog.state.items,
		savedGroups.value, defaultGroupName.value,
	));
	watch([groups, () => catalog.state.loading, loadingGroups, groupsLoadError], ([value, loading, loadingGroupList, groupListError]) => {
		if (loading || loadingGroupList || groupListError) return;
		const showDraftGroupFirst = hasDraft.value && !displayedGroups.value.some(group => group.id === defaultGameGroup);
		replaceGroups(value);
		if (showDraftGroupFirst) moveGroupToStart(defaultGameGroup);
	});
	function reloadCatalog() {
		void loadGroups();
		void catalog.load(catalog.state.organizationId, 1);
	}
	onMounted(reloadCatalog);
	useCentralRecovery(reloadCatalog, () => loadingGroups.value || catalog.state.loading || catalog.state.deleting || Boolean(catalog.state.deleteTarget));
	onBeforeUnmount(catalog.dispose);

	function addGame() {
		hasDraft.value = true;
		groupsExpanded.value = true;
	}
	async function loadGroups() {
		loadingGroups.value = true;
		groupsLoadError.value = "";
		try { savedGroups.value = await softwareApi.getGroups(1); }
		catch (error) { groupsLoadError.value = softwareError(error); }
		finally { loadingGroups.value = false; }
	}
	function reloadGroupsIfNeeded() {
		if (loadingGroups.value || groupsLoadError.value) void loadGroups();
	}
	function applyMove(ids, groupId) {
		catalog.state.items = catalog.state.items.map(game => ids.includes(game.id) ? { ...game, groupIds: groupId ? [groupId] : [] } : game);
		selectedGames.value = [];
	}
	function selectGame(item, event) {
		const selected = selectedGames.value;
		selectedGames.value = !event?.ctrlKey && !event?.metaKey ? [item]
			: selected.some(other => other.id === item.id) ? selected.filter(other => other.id !== item.id) : [...selected, item];
	}
	function removeSelected() {
		const selected = selectedGames.value;
		const saved = selected.filter(item => !item.draft);
		if (saved.length) catalog.askDelete(saved);
		else if (selected.some(item => item.draft)) {
			hasDraft.value = false;
			selectedGames.value = selectedGames.value.filter(item => !item.draft);
		}
	}
	async function removeConfirmed() {
		const removed = new Set(await catalog.remove());
		selectedGames.value = selectedGames.value.filter(item => !removed.has(item.id));
	}
	const reorderGames = ({ groupId, gameId, targetGameId, position }) =>
		reorderItems({ groupId, itemId: gameId, targetItemId: targetGameId, position });
</script>

<route lang="yaml">
meta:
  layout: default
  title: Игры
  titleKey: navigation.games
  icon: game-controller
  parentTitle: Приложения
  parentTitleKey: navigation.applications
</route>

<style scoped lang="scss">
	.games-page__group {
		&--drop-before,
		&--drop-after {
			&::before {
				position: absolute;
				z-index: 3;
				right: 0;
				left: 0;
				height: 3px;
				border-radius: 3px;
				background: rgb(var(--v-theme-primary));
				content: "";
			}
		}

		&--drop-before::before {
			top: -5px;
		}

		&--drop-after::before {
			bottom: -5px;
		}
	}
</style>

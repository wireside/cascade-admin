<template>
	<div class="d-flex flex-column ga-4">
		<games-toolbar
			v-model:expanded="groupsExpanded"
			:groups="displayedGroups"
			:selected-games="selectedGames"
			@create-game="addGame"
			@create-group="openGroupDialog"
			@move-games="openMoveDialog"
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
					@edit-group="openGroupDialog"
				/>
			</div>
		</div>
		<v-alert v-if="catalog.state.error || catalog.state.loadMoreError" type="error" variant="tonal" density="compact">
			{{ t(catalog.state.error || catalog.state.loadMoreError) }}
		</v-alert>
		<v-progress-linear v-if="catalog.state.loading" indeterminate />
		<v-alert v-if="groupsLoadError" type="error" variant="tonal" density="compact">
			{{ t(groupsLoadError) }}
			<v-btn variant="text" :loading="loadingGroups" @click="loadGroups">{{ t('software.actions.retry') }}</v-btn>
		</v-alert>
		<v-btn v-if="catalog.state.page < catalog.state.pages" variant="text"
			:loading="catalog.state.loadingMore" :disabled="catalog.state.loading || catalog.state.deleting" @click="catalog.loadMore()">{{ t('software.loadMore') }}</v-btn>
		<v-dialog v-model="groupDialog" :persistent="savingGroup" max-width="440">
			<v-card color="menu" :title="t(editingGroupId ? 'software.gameGroups.edit' : 'software.gameGroups.create')">
				<form @submit.prevent="saveGroup">
					<v-card-text>
						<v-text-field v-model="groupName" :label="t('software.gameGroups.name')" maxlength="50"
							:disabled="savingGroup" :error-messages="groupError ? [t(groupError)] : []" autofocus @update:model-value="groupError = ''" />
					</v-card-text>
					<v-card-actions>
						<v-spacer />
						<v-btn :disabled="savingGroup" @click="groupDialog = false">{{ t('software.actions.cancel') }}</v-btn>
						<v-btn color="primary" type="submit" :disabled="!groupName.trim()" :loading="savingGroup">
							{{ t(editingGroupId ? 'software.actions.save' : 'software.gameGroups.create') }}
						</v-btn>
					</v-card-actions>
				</form>
			</v-card>
		</v-dialog>
		<v-dialog v-model="moveDialog" :persistent="movingGames" max-width="440">
			<v-card color="menu" :title="t('software.gameGroups.move')">
				<form @submit.prevent="moveGames">
					<v-card-text>
						<v-select v-model="targetGroupId" :items="moveTargets" item-title="name" item-value="id"
							:label="t('software.gameGroups.target')" :disabled="movingGames"
							:error-messages="moveError ? [t(moveError)] : []" @update:model-value="moveError = ''" />
						<p v-if="selectedGames.some(game => game.groupIds?.length > 1)" class="text-body-2">{{ t('software.gameGroups.moveHint') }}</p>
					</v-card-text>
					<v-card-actions>
						<v-spacer />
						<v-btn :disabled="movingGames" @click="moveDialog = false">{{ t('software.actions.cancel') }}</v-btn>
						<v-btn color="primary" type="submit" :disabled="!targetGroupId" :loading="movingGames">{{ t('software.gameGroups.moveAction') }}</v-btn>
					</v-card-actions>
				</form>
			</v-card>
		</v-dialog>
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
	import { computed, onMounted, onBeforeUnmount, ref, watch } from "vue";
	import { useI18n } from "vue-i18n";
	import { softwareApi, softwareError } from "@/api/software";
	import { createSoftwareCatalogModel } from "@/composables/useSoftwareCatalog";
	import { useGroupedOrder } from "@/composables/useGroupedOrder";
	import { defaultGameGroup, groupGames } from "@/helpers/gameGroups";

	const { t } = useI18n();
	const catalog = createSoftwareCatalogModel(undefined, 1);
	const groupsExpanded = ref(true);
	const selectedGames = ref([]);
	const savedGroups = ref([]), loadingGroups = ref(true), groupsLoadError = ref("");
	const groupDialog = ref(false), groupName = ref(""), groupError = ref("");
	const editingGroupId = ref(null), savingGroup = ref(false);
	const moveDialog = ref(false), movingGames = ref(false), moveError = ref(""), targetGroupId = ref(null);
	const hasDraft = ref(false);
	const { displayedGroups, replaceGroups, dragOverGroupId, groupDropPosition, reorderItems, moveGroupToStart, startGroupDrag,
		onGroupDragOver, onGroupDragLeave, dropGroup, endGroupDrag } = useGroupedOrder({
		storageKey: "cascade-central-game-groups-order", initialGroups: [], itemsKey: "games", groupHeaderSelector: ".games-group__header",
	});
	const defaultGroupName = computed(() => t("software.gameGroups.other"));
	const moveTargets = computed(() => [{ id: defaultGameGroup, name: defaultGroupName.value }, ...savedGroups.value]);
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
	onMounted(() => { void catalog.load(); void loadGroups(); });
	onBeforeUnmount(catalog.dispose);

	function addGame() {
		hasDraft.value = true;
		groupsExpanded.value = true;
	}
	async function loadGroups() {
		loadingGroups.value = true;
		groupsLoadError.value = "";
		try { savedGroups.value = await softwareApi.getGroups(); }
		catch (error) { groupsLoadError.value = softwareError(error); }
		finally { loadingGroups.value = false; }
	}
	function openGroupDialog(group) {
		editingGroupId.value = group?.id ?? null;
		groupName.value = group?.name ?? "";
		groupError.value = "";
		groupDialog.value = true;
	}
	async function saveGroup() {
		const name = groupName.value.trim();
		if (!name || savingGroup.value) return;
		if (name.toLowerCase() === defaultGroupName.value.toLowerCase()) {
			groupError.value = "software.gameGroups.duplicate";
			return;
		}
		savingGroup.value = true;
		try {
			const group = await softwareApi.saveGroup(name, editingGroupId.value);
			savedGroups.value = editingGroupId.value
				? savedGroups.value.map(previous => previous.id === group.id ? group : previous)
				: [...savedGroups.value, group];
			groupDialog.value = false;
			if (loadingGroups.value || groupsLoadError.value) await loadGroups();
		} catch (error) { groupError.value = softwareError(error); }
		finally { savingGroup.value = false; }
	}
	function openMoveDialog() {
		targetGroupId.value = null;
		moveError.value = "";
		moveDialog.value = true;
	}
	async function moveGames() {
		const ids = selectedGames.value.filter(game => !game.draft).map(game => game.id);
		if (!ids.length || !targetGroupId.value || movingGames.value) return;
		const groupId = targetGroupId.value === defaultGameGroup ? null : targetGroupId.value;
		movingGames.value = true;
		try {
			await softwareApi.moveGames(ids, groupId);
			catalog.state.items = catalog.state.items.map(game => ids.includes(game.id) ? { ...game, groupIds: groupId ? [groupId] : [] } : game);
			selectedGames.value = [];
			moveDialog.value = false;
		} catch (error) { moveError.value = softwareError(error); }
		finally { movingGames.value = false; }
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
  icon: game-controller
  parentTitle: Приложения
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

<template>
	<div class="d-flex flex-column ga-4">
		<apps-toolbar
			v-model:expanded="groupsExpanded"
			:groups="displayedGroups"
			:selected-apps="selectedApps"
			@create-app="addApp"
			@create-group="groupDialogs?.openGroup()"
			@move-apps="groupDialogs?.openMove()"
		/>

		<div class="apps-page__groups d-flex flex-column ga-2">
			<div
				v-for="group in displayedGroups"
				:key="group.id"
				:class="{
					'apps-page__group--drop-before': dragOverGroupId === group.id && groupDropPosition === 'before',
					'apps-page__group--drop-after': dragOverGroupId === group.id && groupDropPosition === 'after',
				}"
				class="apps-page__group position-relative"
				@dragover.prevent="onGroupDragOver($event, group)"
				@dragleave="onGroupDragLeave($event, group)"
				@drop.prevent="dropGroup(group)"
			>
				<apps-group
					:group="group"
					:expanded="groupsExpanded"
					:selected-apps="selectedApps"
					:loading="catalog.state.loading"
					@select-app="selectApp"
					@delete-selected="removeSelected"
					@reorder-apps="reorderApps"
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
		<software-group-dialogs ref="groupDialogs" v-model="savedGroups" :selected="selectedApps" programs
			@saved="reloadGroupsIfNeeded" @moved="applyMove" />
		<v-dialog :model-value="Boolean(catalog.state.deleteTarget)" :persistent="catalog.state.deleting" max-width="440"
			@update:model-value="!$event && catalog.cancelDelete()">
			<v-card color="menu" :title="t('software.actions.delete')">
				<v-card-text>
					{{ catalog.state.deleteTargets.length > 1
						? t('software.deleteProgramsDescription', { count: catalog.state.deleteTargets.length })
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
	import { defaultGameGroup, groupPrograms } from "@/helpers/gameGroups";

	const { t } = useI18n();
	const catalog = createSoftwareCatalogModel(undefined, 2);
	const groupsExpanded = ref(true);
	const selectedApps = ref([]);
	const savedGroups = ref([]), loadingGroups = ref(true), groupsLoadError = ref("");
	const groupDialogs = ref(null);
	const hasDraft = ref(false);
	const { displayedGroups, replaceGroups, dragOverGroupId, groupDropPosition, reorderItems, moveGroupToStart, startGroupDrag,
		onGroupDragOver, onGroupDragLeave, dropGroup, endGroupDrag } = useGroupedOrder({
		storageKey: "cascade-apps-order", initialGroups: [], itemsKey: "apps", groupHeaderSelector: ".apps-group__header",
	});
	const groups = computed(() => groupPrograms(
		hasDraft.value ? [...catalog.state.items, { id: "new", name: t("software.programGroups.newApp"), draft: true }] : catalog.state.items,
		savedGroups.value, t("software.gameGroups.other"),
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

	function addApp() {
		hasDraft.value = true;
		groupsExpanded.value = true;
	}
	async function loadGroups() {
		loadingGroups.value = true;
		groupsLoadError.value = "";
		try { savedGroups.value = await softwareApi.getGroups(2); }
		catch (error) { groupsLoadError.value = softwareError(error); }
		finally { loadingGroups.value = false; }
	}
	function reloadGroupsIfNeeded() {
		if (loadingGroups.value || groupsLoadError.value) void loadGroups();
	}
	function applyMove(ids, groupId) {
		catalog.state.items = catalog.state.items.map(app => ids.includes(app.id) ? { ...app, groupIds: groupId ? [groupId] : [] } : app);
		selectedApps.value = [];
	}
	function selectApp(item, event) {
		const selected = selectedApps.value;
		selectedApps.value = !event?.ctrlKey && !event?.metaKey ? [item]
			: selected.some(other => other.id === item.id) ? selected.filter(other => other.id !== item.id) : [...selected, item];
	}
	function removeSelected() {
		const saved = selectedApps.value.filter(item => !item.draft);
		if (saved.length) catalog.askDelete(saved);
		else if (selectedApps.value.some(item => item.draft)) {
			hasDraft.value = false;
			selectedApps.value = [];
		}
	}
	async function removeConfirmed() {
		await catalog.remove(softwareApi.removePrograms);
		if (!catalog.state.deleteTarget) selectedApps.value = [];
	}
	const reorderApps = ({ groupId, appId, targetAppId, position }) =>
		reorderItems({ groupId, itemId: appId, targetItemId: targetAppId, position });
</script>

<route lang="yaml">
meta:
  layout: default
  title: Программы
  titleKey: navigation.programs
  icon: four-leaf-clover
  parentTitle: Приложения
  parentTitleKey: navigation.applications
</route>

<style scoped lang="scss">
	.apps-page__group {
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

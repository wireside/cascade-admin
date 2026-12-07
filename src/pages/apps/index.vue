<template>
	<div class="d-flex flex-column ga-4">
		<apps-toolbar
			v-model:expanded="groupsExpanded"
			:groups="displayedGroups"
			:selected-apps="selectedApps"
			@create-app="addApp"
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
					@delete-selected="removeSelected(group)"
					@reorder-apps="reorderApps"
					@group-drag-start="startGroupDrag"
					@group-drag-end="endGroupDrag"
				/>
			</div>
		</div>
		<v-alert v-if="catalog.state.error || catalog.state.loadMoreError" type="error" variant="tonal" density="compact">
			{{ t(catalog.state.error || catalog.state.loadMoreError) }}
		</v-alert>
		<v-progress-linear v-if="catalog.state.loading" indeterminate />
		<v-btn v-if="catalog.state.page < catalog.state.pages" variant="text"
			:loading="catalog.state.loadingMore" :disabled="catalog.state.loading || catalog.state.deleting" @click="catalog.loadMore()">{{ t('software.loadMore') }}</v-btn>
		<v-dialog :model-value="Boolean(catalog.state.deleteTarget)" :persistent="catalog.state.deleting" max-width="440"
			@update:model-value="!$event && catalog.cancelDelete()">
			<v-card color="menu" :title="t('software.actions.delete')">
				<v-card-text>
					{{ t('software.deleteDescription', { name: catalog.state.deleteTarget?.name }) }}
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
	import { useRouter } from "vue-router";
	import { createSoftwareCatalogModel } from "@/composables/useSoftwareCatalog";
	import { useGroupedOrder } from "@/composables/useGroupedOrder";

	const router = useRouter();
	const { t } = useI18n();
	const catalog = createSoftwareCatalogModel(undefined, 2);
	const groupsExpanded = ref(true);
	const selectedApps = ref([]);
	const { displayedGroups, replaceGroups, dragOverGroupId, groupDropPosition, reorderItems, startGroupDrag,
		onGroupDragOver, onGroupDragLeave, dropGroup, endGroupDrag } = useGroupedOrder({
		storageKey: "cascade-apps-order", initialGroups: [], itemsKey: "apps", groupHeaderSelector: ".apps-group__header",
	});
	const groups = computed(() => {
		const grouped = new Map();
		for (const item of catalog.state.items) {
			const id = item.organizationId || "ungrouped";
			if (!grouped.has(id)) grouped.set(id, { id, isDefault: true,
				name: catalog.state.organizations.find(org => org.id === id)?.name || "Без группы", apps: [] });
			grouped.get(id).apps.push({ ...item, img: item.logoUrl || item.imageUrl });
		}
		return [...grouped.values()];
	});
	watch(groups, value => { if (!catalog.state.loading) replaceGroups(value); });
	onMounted(() => { void catalog.loadOrganizations(); void catalog.load(); });
	onBeforeUnmount(catalog.dispose);

	const addApp = () => router.push("/apps/new");
	function selectApp(item, event) {
		const selected = selectedApps.value;
		selectedApps.value = !event?.ctrlKey && !event?.metaKey ? [item]
			: selected.some(other => other.id === item.id) ? selected.filter(other => other.id !== item.id) : [...selected, item];
	}
	function removeSelected(group) {
		const selected = selectedApps.value.filter(item => group.apps.some(other => other.id === item.id));
		if (selected.length === 1) catalog.askDelete(selected[0]);
	}
	async function removeConfirmed() {
		await catalog.remove();
		if (!catalog.state.deleteTarget) selectedApps.value = [];
	}
	const reorderApps = ({ groupId, appId, targetAppId, position }) =>
		reorderItems({ groupId, itemId: appId, targetItemId: targetAppId, position });
</script>

<route lang="yaml">
meta:
  layout: default
  title: Программы
  icon: four-leaf-clover
  parentTitle: Приложения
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

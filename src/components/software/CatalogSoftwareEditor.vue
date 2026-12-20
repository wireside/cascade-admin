<template>
	<s-editor-layout :title="state.form.name || t('software.appEditor.settings')" tone="orange">
		<template #form>
			<div class="d-flex flex-column ga-3">
				<v-progress-linear v-if="state.loading || loadingGroups" indeterminate />
				<v-alert v-if="showSoftwareError(state.error)" type="error" variant="tonal" density="compact">{{ t(state.error) }}</v-alert>
				<v-alert v-if="showSoftwareError(groupsError)" type="error" variant="tonal" density="compact">
					{{ t(groupsError) }}
					<v-btn variant="text" :loading="loadingGroups" @click="loadGroups">{{ t('software.actions.retry') }}</v-btn>
				</v-alert>
				<app-edit-form v-if="state.ready" v-model:name="state.form.name" v-model:group-ids="groupIds"
					v-model:icon="state.form.logoUrl" v-model:paths="paths" v-model:arguments="state.form.launchArguments"
					:fallback-image="state.form.imageUrl" :groups="groups" :disabled="state.saving"
					:groups-disabled="loadingGroups || Boolean(groupsError) || !canAssignGroups"
					:show-empty-groups="canAssignGroups && !loadingGroups && !groupsError && !groups.length"
					catalog class="w-100" @submit="save">
					<template #organization>
						<v-select :model-value="state.form.organizationId" :items="state.organizations" item-title="name" item-value="id"
							:label="t('software.fields.organization')" :disabled="state.saving" density="compact" hide-details
							@update:model-value="model.changeOrganization" />
					</template>
					<v-expansion-panels>
						<v-expansion-panel :title="t('software.programGroups.additionalSettings')">
							<v-expansion-panel-text>
								<div class="d-flex flex-column ga-3">
									<software-scope-fields :model="model" :disabled="state.saving" />
									<v-select v-model="state.form.category" :items="categories" :label="t('software.fields.category')" />
									<div class="d-flex align-start ga-2">
										<v-text-field v-model="state.steamValue" :label="t('software.steam.value')" :disabled="state.saving || state.lookingUp" />
										<v-btn type="button" prepend-icon="copy" :loading="state.lookingUp" :disabled="state.saving"
											@click="model.lookupSteam()">{{ t('software.gameEditor.importSteam') }}</v-btn>
									</div>
									<v-alert v-if="state.steamError" type="error" variant="tonal" density="compact">{{ t(state.steamError) }}</v-alert>
									<v-text-field v-model="state.form.steamAppId" label="Steam App ID" />
									<v-text-field v-model="state.form.imageUrl" :label="t('software.fields.image')" />
								</div>
							</v-expansion-panel-text>
						</v-expansion-panel>
					</v-expansion-panels>
					<div class="d-flex justify-end ga-2">
						<v-btn variant="text" to="/apps" :disabled="state.saving">{{ t('software.actions.cancel') }}</v-btn>
						<v-btn type="submit" prepend-icon="floppy-disk" color="primary" :disabled="!model.canSave.value || loadingGroups || Boolean(groupsError)"
							:loading="state.saving">{{ t('software.actions.save') }}</v-btn>
					</div>
				</app-edit-form>
			</div>
		</template>
	</s-editor-layout>
</template>

<script setup>
	import { useCentralRecovery } from "@/composables/useCentralRecovery";
	import { computed, onBeforeUnmount, ref, watch } from "vue";
	import { useI18n } from "vue-i18n";
	import { useRoute, useRouter } from "vue-router";
	import SoftwareScopeFields from "./SoftwareScopeFields.vue";
	import { createSoftwareEditorModel } from "@/composables/useSoftwareEditor";
	import { softwareApi, softwareError, showSoftwareError } from "@/api/software";
	import { useDeviceCatalogStore } from "@/store/deviceCatalog";

	const route = useRoute(), router = useRouter();
	const { t } = useI18n();
	const categories = computed(() => [
		{ title: t("navigation.games"), value: 1 },
		{ title: t("navigation.programs"), value: 2 },
		{ title: t("software.categories.gameAndProgram"), value: 3 },
		{ title: t("software.categories.none"), value: 0 },
	]);
	const programCategory = 2;
	const model = createSoftwareEditorModel(undefined, programCategory);
	const { state } = model;
	const deviceCatalog = useDeviceCatalogStore();
	const organizationId = computed(() => deviceCatalog.selectedOrganizationId);
	const groups = ref([]), loadingGroups = ref(true), groupsError = ref("");
	const canAssignGroups = computed(() => (state.form.category & programCategory) !== 0);
	const groupIds = computed({
		get: () => canAssignGroups.value ? state.form.groupIds.filter(id => groups.value.some(group => group.id === id)) : [],
		set: ids => { state.form.groupIds = ids; },
	});
	const paths = computed({
		get: () => [state.form.relativePath],
		set: ([path]) => { state.form.relativePath = path; },
	});

	const retry = ref(0);
	watch([() => route.params.id, retry], ([id]) => {
		if (typeof id === "string") void model.open(id, { organizationId: organizationId.value });
	}, { immediate: true });
	watch([organizationId, () => state.ready], ([id, ready]) => {
		if (route.params.id === "new" && ready && !state.form.organizationId && state.organizations.some(org => org.id === id)) {
			void model.changeOrganization(id);
		}
	});
	onBeforeUnmount(model.dispose);

	async function loadGroups() {
		loadingGroups.value = true;
		groupsError.value = "";
		try { groups.value = await softwareApi.getGroups(programCategory); }
		catch (error) { groupsError.value = softwareError(error); }
		finally { loadingGroups.value = false; }
	}
	void loadGroups();
	useCentralRecovery(() => {
		if (!state.ready) retry.value++;
		else if (state.scopeError) void model.loadScope();
		void loadGroups();
	}, () => state.loading || state.loadingScope || state.saving || loadingGroups.value);

	async function save() {
		if (!loadingGroups.value && !groupsError.value && await model.save(groupIds.value, programCategory)) await router.push("/apps");
	}
</script>

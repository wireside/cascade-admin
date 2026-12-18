<template>
	<s-editor-layout :title="state.form.name || t('software.gameEditor.settings')" tone="red">
		<template #form>
			<v-progress-linear v-if="state.loading || loadingGroups" indeterminate />
			<v-alert v-if="showSoftwareError(state.error || groupsError)" type="error" variant="tonal" density="compact">{{ t(state.error || groupsError) }}</v-alert>
			<game-edit-form v-if="state.ready" v-model:name="state.form.name" v-model:description="description"
				v-model:group-ids="gameGroupIds" :groups="groups"
				v-model:cover="state.form.imageUrl" v-model:icon="state.form.logoUrl" v-model:paths="paths"
				v-model:arguments="state.form.launchArguments" catalog :disabled="state.saving || loadingGroups || Boolean(groupsError)" :steam-available="Boolean(steamResult)"
				:steam-loading="steamLoading" :steam-message="steamMessageKey ? t(steamMessageKey) : ''" class="w-100"
				@import-steam="importSteam" @submit="save">
				<v-select v-if="chooseOrganization" :model-value="state.form.organizationId" :items="state.organizations"
					item-title="name" item-value="id" :label="t('software.fields.organization')" :disabled="state.saving"
					density="compact" hide-details @update:model-value="model.changeOrganization" />
				<div class="d-flex justify-end ga-2">
					<v-btn variant="text" to="/games" :disabled="state.saving">{{ t('software.gameEditor.cancel') }}</v-btn>
				<v-btn prepend-icon="floppy-disk" type="submit" color="primary" :disabled="!model.canSave.value || loadingGroups || Boolean(groupsError)"
						:loading="state.saving">{{ t('software.actions.save') }}</v-btn>
				</div>
			</game-edit-form>
		</template>
		<template #aside>
			<game-preview :game-name="state.form.name" :image="state.form.logoUrl || state.form.imageUrl || dotaImage" />
		</template>
	</s-editor-layout>
</template>

<script setup>
	import { useCentralRecovery } from "@/composables/useCentralRecovery";
	import { computed, onBeforeUnmount, ref, watch } from "vue";
	import { useI18n } from "vue-i18n";
	import { useRoute, useRouter } from "vue-router";
	import dotaImage from "@/assets/images/games/dota.png";
	import { softwareApi, softwareActionError, softwareError, showSoftwareError } from "@/api/software";
	import { createSoftwareEditorModel } from "@/composables/useSoftwareEditor";
	import { useDeviceCatalogStore } from "@/store/deviceCatalog";

	const route = useRoute(), router = useRouter();
	const { t } = useI18n();
	const model = createSoftwareEditorModel(undefined, 1);
	const { state } = model;
	const deviceCatalog = useDeviceCatalogStore();
	const description = ref("");
	const groups = ref([]), loadingGroups = ref(true), groupsError = ref("");
	const gameGroupIds = computed({
		get: () => state.form.groupIds.filter(id => groups.value.some(group => group.id === id)),
		set: ids => { state.form.groupIds = ids; },
	});
	const chooseOrganization = ref(false);
	const steamResult = ref(null), steamLoading = ref(false), steamMessageKey = ref("");
	const paths = computed({
		get: () => [state.form.relativePath],
		set: ([path]) => { state.form.relativePath = path; },
	});

	const retry = ref(0);
	watch([() => route.params.id, retry], async ([id], _, onCleanup) => {
		description.value = "";
		chooseOrganization.value = false;
		if (typeof id !== "string") return;
		let cancelled = false;
		onCleanup(() => { cancelled = true; });
		const organizationId = deviceCatalog.locations.find(club => club.id === deviceCatalog.locationId)?.organizationId;
		await model.open(id, { fixedScope: true, organizationId });
		if (!cancelled) chooseOrganization.value = id === "new" && !state.form.organizationId;
	}, { immediate: true });
	onBeforeUnmount(model.dispose);

	async function loadGroups() {
		loadingGroups.value = true;
		groupsError.value = "";
		try { groups.value = await softwareApi.getGroups(1); }
		catch (error) { groupsError.value = softwareError(error); }
		finally { loadingGroups.value = false; }
	}
	void loadGroups();
	useCentralRecovery(() => {
		if (!state.ready) retry.value++;
		else if (state.scopeError) void model.loadScope();
		void loadGroups();
	}, () => state.loading || state.loadingScope || state.saving || loadingGroups.value);

	watch([() => state.form.name, () => state.ready], ([name, ready], _, onCleanup) => {
		steamResult.value = null;
		steamMessageKey.value = "";
		steamLoading.value = false;
		const title = name.trim();
		if (!ready || !title) return;
		const request = new AbortController();
		const timer = setTimeout(async () => {
			steamLoading.value = true;
			try {
				const result = await softwareApi.lookupSteam(title, request.signal);
				if (!request.signal.aborted) steamResult.value = result;
			} catch (error) {
				const errorKey = softwareActionError(error);
				if (!request.signal.aborted) steamMessageKey.value = errorKey === "software.errors.notFound" ? "software.steam.noTitleMatch" : errorKey;
			} finally {
				if (!request.signal.aborted) steamLoading.value = false;
			}
		}, 350);
		onCleanup(() => { clearTimeout(timer); request.abort(); });
	}, { flush: "sync" });

	function importSteam() {
		if (!steamResult.value) return;
		const result = steamResult.value;
		model.importSteam(result);
		description.value = (result.description || "").slice(0, 1000);
	}

	async function save() {
		if (!loadingGroups.value && !groupsError.value && await model.save(gameGroupIds.value, 1)) await router.push("/games");
	}
</script>

<route lang="yaml">
meta:
  layout: default
  title: Настройка игры
  titleKey: software.gameEditor.settings
  icon: game-controller
  parentTitle: Игры
  parentTitleKey: navigation.games
  parentRoute: /games/
</route>

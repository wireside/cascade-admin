<template>
	<s-editor-layout :title="state.form.name || (game ? 'Настройка игры' : 'Настройка программы')" :tone="game ? 'red' : 'orange'">
		<template #form>
			<div class="d-flex flex-column ga-3">
				<v-progress-linear v-if="state.loading || loadingGroups" indeterminate />
				<v-alert v-if="state.error" type="error" variant="tonal" density="compact">{{ t(state.error) }}</v-alert>
				<v-alert v-if="groupsError" type="error" variant="tonal" density="compact">
					{{ t(groupsError) }}
					<v-btn variant="text" :loading="loadingGroups" @click="loadGroups">{{ t('software.actions.retry') }}</v-btn>
				</v-alert>
				<template v-if="state.ready">
					<s-editor-section title="Основные данные">
						<v-text-field v-model="state.form.name" :label="t('software.fields.name')" prepend-inner-icon="magnifying-glass" />
						<div class="d-flex align-start ga-2">
							<v-text-field v-model="state.steamValue" :label="t('software.steam.value')" :disabled="state.saving || state.lookingUp" />
							<v-btn prepend-icon="copy" :loading="state.lookingUp" :disabled="state.saving"
								@click="model.lookupSteam()">{{ t('software.gameEditor.importSteam') }}</v-btn>
						</div>
						<v-alert v-if="state.steamError" type="error" variant="tonal" density="compact">{{ t(state.steamError) }}</v-alert>
						<v-select v-model="groupIds" :items="groups" item-title="name" item-value="id" menu-icon="down"
							:label="t('software.programGroups.title')" :placeholder="t('software.gameGroups.other')"
							:disabled="state.saving || loadingGroups || Boolean(groupsError) || !canAssignGroups" multiple hide-details />
					</s-editor-section>
					<software-scope-fields :model="model" :disabled="state.saving" />
					<v-select v-model="state.form.category" :items="categories" :label="t('software.fields.category')" />
					<s-editor-section title="Медиа файлы">
						<v-text-field v-model="state.form.steamAppId" label="Steam App ID" />
						<v-text-field v-model="state.form.imageUrl" :label="t('software.fields.image')" />
						<v-text-field v-model="state.form.logoUrl" :label="t('software.fields.logo')" />
					</s-editor-section>
					<s-editor-launch-settings v-model:paths="paths" v-model:arguments="state.form.launchArguments" catalog />
					<div class="d-flex justify-end ga-2">
						<v-btn variant="text" :to="basePath" :disabled="state.saving">{{ t('software.actions.cancel') }}</v-btn>
						<v-btn prepend-icon="floppy-disk" color="primary" :disabled="!model.canSave.value || loadingGroups || Boolean(groupsError)"
							:loading="state.saving" @click="save">{{ t('software.actions.save') }}</v-btn>
					</div>
				</template>
			</div>
		</template>
		<template v-if="game" #aside>
			<game-preview :game-name="state.form.name" :image="state.form.logoUrl || state.form.imageUrl" />
		</template>
	</s-editor-layout>
</template>

<script setup>
	import { computed, onBeforeUnmount, ref, watch } from "vue";
	import { useI18n } from "vue-i18n";
	import { useRoute, useRouter } from "vue-router";
	import SoftwareScopeFields from "./SoftwareScopeFields.vue";
	import { createSoftwareEditorModel } from "@/composables/useSoftwareEditor";
	import { softwareApi, softwareError } from "@/api/software";

	const props = defineProps({ game: Boolean });
	const route = useRoute(), router = useRouter();
	const { t } = useI18n();
	const basePath = computed(() => props.game ? "/games" : "/apps");
	const categories = [{ title: "Игры", value: 1 }, { title: "Программы", value: 2 }, { title: "Игры и программы", value: 3 }, { title: "Без категории", value: 0 }];
	const model = createSoftwareEditorModel(undefined, props.game ? 1 : 2);
	const { state } = model;
	const groups = ref([]), loadingGroups = ref(true), groupsError = ref("");
	const groupCategory = computed(() => props.game ? 1 : 2);
	const canAssignGroups = computed(() => (state.form.category & groupCategory.value) !== 0);
	const groupIds = computed({
		get: () => canAssignGroups.value ? state.form.groupIds.filter(id => groups.value.some(group => group.id === id)) : [],
		set: ids => { state.form.groupIds = ids; },
	});
	const paths = computed({
		get: () => [state.form.relativePath],
		set: ([path]) => { state.form.relativePath = path; },
	});

	watch(() => route.params.id, id => { if (typeof id === "string") void model.open(id); }, { immediate: true });
	onBeforeUnmount(model.dispose);

	async function loadGroups() {
		loadingGroups.value = true;
		groupsError.value = "";
		try { groups.value = await softwareApi.getGroups(groupCategory.value); }
		catch (error) { groupsError.value = softwareError(error); }
		finally { loadingGroups.value = false; }
	}
	void loadGroups();

	async function save() {
		if (!loadingGroups.value && !groupsError.value && await model.save(groupIds.value, groupCategory.value)) await router.push(basePath.value);
	}
</script>

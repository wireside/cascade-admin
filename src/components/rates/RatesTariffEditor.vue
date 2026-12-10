<template>
	<section v-if="state.open" ref="editorElement" class="bg-panel rounded-lg pa-4 d-flex flex-column ga-3" aria-labelledby="tariff-editor-title">
		<h2 id="tariff-editor-title" class="text-h6">{{ t(state.id ? 'rates.editor.title' : 'rates.actions.add') }}</h2>
		<v-progress-linear v-if="state.loadingTariff" indeterminate :aria-label="t('rates.editor.loading')" />
		<v-alert v-if="state.error" type="error" variant="tonal" role="alert">
			{{ state.error }}
			<v-btn v-if="!state.ready" variant="text" :disabled="state.loadingTariff || state.loadingSchedule" @click="reload">{{ t('rates.actions.reload') }}</v-btn>
		</v-alert>
		<v-form v-if="!state.loadingTariff && (!state.id || state.savedCore)" id="tariff-form" class="d-flex flex-column ga-3" :disabled="state.saving" @submit.prevent="save">
			<v-row dense>
				<v-col cols="12" sm="6" lg="4">
					<v-text-field v-model="state.form.name" :label="t('rates.fields.nameRequired')" maxlength="255" density="compact" hide-details />
				</v-col>
				<v-col cols="12" sm="6" lg="4">
					<v-select :model-value="state.form.organizationId" :items="organizations" item-title="name" item-value="id"
						:label="t('rates.fields.organizationRequired')" :disabled="state.reserve" density="compact" hide-details :menu-props="menuProps" @update:model-value="model.changeOrganization" />
				</v-col>
				<v-col cols="12" sm="6" lg="2">
					<v-text-field v-model="state.form.price" :label="t('rates.fields.priceRequired')" inputmode="decimal" density="compact" hide-details />
				</v-col>
				<v-col cols="12" sm="6" lg="2">
					<v-text-field v-model="model.durationInput.value" :label="t('rates.fields.durationRequired')" :placeholder="t('rates.fields.durationPlaceholder')" density="compact" hide-details @blur="model.normalizeDuration" />
				</v-col>
			</v-row>
			<template v-if="!state.reserve">
			<h3 class="text-subtitle-2">{{ t('rates.fields.scope') }}</h3>
			<v-alert v-if="state.scopeError" type="error" variant="tonal" role="alert">
				{{ state.scopeError }}
				<v-btn variant="text" :disabled="state.loadingScope" @click="model.loadScope">{{ t('rates.actions.reload') }}</v-btn>
			</v-alert>
			<v-progress-linear v-if="state.loadingScope" indeterminate :aria-label="t('rates.editor.loadingScope')" />
			<v-row dense>
				<v-col cols="12" sm="6" lg="3">
					<v-select :model-value="state.form.clusterId" :items="state.scope.clusters" item-title="name" item-value="id" clearable
						:label="t('rates.fields.cluster')" density="compact" :disabled="scopeDisabled" hide-details :menu-props="menuProps" @update:model-value="model.changeCluster" />
				</v-col>
				<v-col cols="12" sm="6" lg="3">
					<v-select :model-value="state.form.locationId" :items="model.locations.value" item-title="name" item-value="id" clearable
						:label="t('rates.fields.location')" density="compact" :disabled="scopeDisabled" hide-details :menu-props="menuProps" @update:model-value="model.changeLocation" />
				</v-col>
				<v-col cols="12" sm="6" lg="3">
					<v-select :model-value="state.form.zoneId" :items="model.zones.value" item-title="name" item-value="id" clearable
						:label="t('rates.fields.zone')" density="compact" :disabled="scopeDisabled" hide-details :menu-props="menuProps" @update:model-value="model.changeZone" />
				</v-col>
				<v-col cols="12" sm="6" lg="3">
					<v-select v-model="state.form.deviceId" :items="deviceOptions" item-title="title" item-value="id" clearable
						:label="t('rates.fields.device')" density="compact" :disabled="scopeDisabled" hide-details :menu-props="menuProps" />
				</v-col>
			</v-row>
			</template>
			<h3 class="text-subtitle-2">{{ t('rates.weekdays.title') }}</h3>
			<v-progress-linear v-if="state.loadingSchedule" indeterminate :aria-label="t('rates.editor.loadingDays')" />
			<rates-weekdays-fields v-if="state.ready" :form="state.form" :disabled="state.saving" />
		</v-form>
		<div class="d-flex flex-wrap justify-end ga-3">
			<v-btn color="button" variant="flat" :disabled="state.saving" @click="close">{{ t('rates.actions.close') }}</v-btn>
			<v-btn color="primary" variant="flat" type="submit" form="tariff-form" :disabled="!model.canSave.value" :loading="state.saving">{{ t('rates.actions.save') }}</v-btn>
		</div>
	</section>
	<v-dialog :model-value="Boolean(state.deleteTarget)" max-width="480" persistent @keydown.esc.stop="model.cancelDelete">
		<v-card :title="t('rates.editor.deleteTitle')">
			<v-card-text class="d-flex flex-column ga-4">
				<p>{{ t('rates.editor.deleteDescription', { name: state.deleteTarget?.name || '' }) }}</p>
				<v-alert v-if="state.deleteError" type="error" variant="tonal" role="alert">{{ state.deleteError }}</v-alert>
			</v-card-text>
			<v-card-actions class="pa-4 ga-2">
				<v-spacer />
				<v-btn color="button" variant="flat" :slim="false" :disabled="state.deleting" @click="model.cancelDelete">{{ t('rates.actions.cancel') }}</v-btn>
				<v-btn color="error" variant="flat" :loading="state.deleting" :disabled="state.deleting" @click="remove">{{ t('rates.actions.deleteTariff') }}</v-btn>
			</v-card-actions>
		</v-card>
	</v-dialog>
</template>

<script setup>
	import { useI18n } from "vue-i18n";
	import { computed, ref } from "vue";
	import { onClickOutside, onKeyStroke } from "@vueuse/core";
	const { t } = useI18n();
	const props = defineProps({ model: { type: Object, required: true }, organizations: { type: Array, required: true } });
	const emit = defineEmits(["changed", "deleted"]);
	const state = props.model.state;
	const editorElement = ref(null);
	const menuProps = { contentClass: "tariff-editor-menu" };
	onClickOutside(editorElement, close, {
		ignore: ["[data-tariff-editor-trigger]", ".tariff-editor-menu", ".profile-menu__dropdown", ".language-select", ".language-select-menu"],
	});
	onKeyStroke("Escape", () => {
		if (state.open && !state.deleteTarget) close();
	});
	const scopeDisabled = computed(() => state.saving || state.loadingScope || Boolean(state.scopeError) || !state.form.organizationId);
	const deviceOptions = computed(() => props.model.devices.value.map((item) => ({ ...item, title: item.name || item.fingerprint || item.id })));
	function reload() {
		props.model.open(state.id ? { id: state.id } : null, state.form.organizationId);
	}
	async function save() {
		const result = await props.model.save();
		if (result) emit("changed", result);
	}
	function close() {
		const result = props.model.close();
		if (result) emit("changed", result);
	}
	async function remove() {
		const result = await props.model.remove();
		if (result) emit("deleted", result);
	}
</script>

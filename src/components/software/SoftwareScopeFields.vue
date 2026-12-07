<template>
	<section class="d-flex flex-column ga-3">
		<h2 class="text-subtitle-1">{{ t('software.scope.title') }}</h2>
		<v-select :model-value="state.form.organizationId" :items="state.organizations" item-title="name" item-value="id"
			:label="t('software.fields.organization')" :disabled="disabled" density="compact" hide-details @update:model-value="model.changeOrganization" />
		<v-alert v-if="state.scopeError" type="error" variant="tonal" role="alert">
			{{ t(state.scopeError) }}
			<v-btn variant="text" :disabled="state.loadingScope" @click="model.loadScope">{{ t('software.actions.retry') }}</v-btn>
		</v-alert>
		<v-progress-linear v-if="state.loadingScope" indeterminate :aria-label="t('software.loading')" />
		<div class="software-scope-grid">
			<v-select :model-value="state.form.clusterId" :items="state.scope.clusters" item-title="name" item-value="id" clearable
				:label="t('software.fields.cluster')" :disabled="scopeDisabled" density="compact" hide-details @update:model-value="model.changeCluster" />
			<v-select :model-value="state.form.locationId" :items="model.locations.value" item-title="name" item-value="id" clearable
				:label="t('software.fields.location')" :disabled="scopeDisabled" density="compact" hide-details @update:model-value="model.changeLocation" />
			<v-select :model-value="state.form.zoneId" :items="model.zones.value" item-title="name" item-value="id" clearable
				:label="t('software.fields.zone')" :disabled="scopeDisabled" density="compact" hide-details @update:model-value="model.changeZone" />
			<v-select v-model="state.form.deviceId" :items="deviceOptions" item-title="title" item-value="id" clearable
				:label="t('software.fields.device')" :disabled="scopeDisabled" density="compact" hide-details />
		</div>
		<p class="text-body-2 text-secondary">{{ t('software.scope.hint') }}</p>
	</section>
</template>

<script setup>
	import { computed } from "vue";
	import { useI18n } from "vue-i18n";
	const props = defineProps({ model: { type: Object, required: true }, disabled: Boolean });
	const { t } = useI18n();
	const state = props.model.state;
	const scopeDisabled = computed(() => props.disabled || state.loadingScope || Boolean(state.scopeError) || !state.form.organizationId);
	const deviceOptions = computed(() => props.model.devices.value.map(item => ({ ...item, title: item.name || item.fingerprint || item.id })));
</script>

<style scoped>
	.software-scope-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr)); gap: 12px; }
</style>

<template>
	<div v-if="typeof restriction?.enabled === 'boolean'" class="d-flex flex-column align-center">
		<v-switch :model-value="restriction.enabled" disabled hide-details color="primary" density="compact"
			:aria-label="t('rates.weekdays.restrictionLabel', { name })" />
		<span v-if="restriction.enabled && restriction.weekdays?.length" class="text-caption">
			{{ restriction.weekdays.map(day => t(`rates.weekdays.short.${day}`)).join(', ') }}
		</span>
	</div>
	<span v-else class="text-caption text-secondary" :title="restriction?.error">{{ t('rates.weekdays.noData') }}</span>
</template>

<script setup>
	import { useI18n } from "vue-i18n";
	const { t } = useI18n();
	defineProps({ restriction: Object, name: String });
</script>

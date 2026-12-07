<template>
	<v-switch v-if="typeof restriction?.enabled === 'boolean'"
		:model-value="restriction.enabled" disabled hide-details color="primary" density="compact"
		:aria-label="t('rates.weekdays.restrictionLabel', { name })" />
	<span v-else class="text-caption text-secondary" :title="restriction?.error">{{ t('rates.weekdays.noData') }}</span>
</template>

<script setup>
	import { useI18n } from "vue-i18n";
	const { t } = useI18n();
	defineProps({ restriction: Object, name: String });
</script>

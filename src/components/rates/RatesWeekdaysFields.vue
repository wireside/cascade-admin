<template>
	<div class="d-flex flex-column ga-2">
		<div class="d-flex align-center flex-wrap ga-3">
			<v-switch v-model="form.enabled" :label="t('rates.weekdays.enabled')" color="primary" density="compact" class="flex-grow-0" :disabled="disabled" hide-details />
			<div class="d-flex flex-wrap ga-1" role="group" :aria-label="t('rates.weekdays.group')">
				<v-btn v-for="day in weekdays" :key="day.value" :aria-label="day.name"
					:aria-pressed="form.weekdays.includes(day.value)" :color="form.weekdays.includes(day.value) ? 'primary' : 'button'"
					:variant="form.weekdays.includes(day.value) ? 'tonal' : 'flat'" :disabled="disabled || !form.enabled"
					min-width="40" height="36" @click="toggle(day.value)">{{ day.label }}</v-btn>
			</div>
		</div>
		<v-alert v-if="form.enabled && !form.weekdays.length" type="warning" variant="tonal">
			{{ t('rates.weekdays.empty') }}
		</v-alert>
	</div>
</template>

<script setup>
	import { computed } from "vue";
	import { useI18n } from "vue-i18n";
	const { t } = useI18n();
	const props = defineProps({ form: { type: Object, required: true }, disabled: Boolean });
	const weekdays = computed(() => Array.from({ length: 7 }, (_, index) => ({
		value: index + 1, label: t(`rates.weekdays.short.${index + 1}`), name: t(`rates.weekdays.names.${index + 1}`),
	})));
	function toggle(value) {
		props.form.weekdays = props.form.weekdays.includes(value)
			? props.form.weekdays.filter((day) => day !== value) : [...props.form.weekdays, value].sort();
	}
</script>

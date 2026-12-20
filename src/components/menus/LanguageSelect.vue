<template>
	<v-select
		class="language-select"
		:model-value="language"
		:items="supportedLanguages"
		:menu-props="{ contentClass: 'language-select-menu' }"
		item-title="title"
		item-value="value"
		:label="t('common.language')"
		:aria-label="t('common.language')"
		base-color="on-surface"
		color="on-surface"
		density="compact"
		hide-details
		min-width="180"
		@update:model-value="setLanguage"
	/>
</template>

<script setup>
	import { useI18n } from "vue-i18n";

	import { supportedLanguages, useLanguage } from "@/plugins/language";

	const { t } = useI18n();

	const { language, setLanguage } = useLanguage();
</script>

<style scoped>
	.language-select :deep(.v-field-label) {
		opacity: 1;
	}
</style>

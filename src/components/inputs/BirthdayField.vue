<template>
	<s-date-input
		v-model="model"
		:placeholder="$t('auth.fields.birthday')"
		prepend-inner-icon="calendar-blank"
	/>
</template>

<script setup>
	const model = defineModel();
</script>

<template>
	<s-text-field
		v-model="model"
		type="email"
		:placeholder="$t('auth.fields.email')"
		prepend-inner-icon="envelope"
	/>
</template>

<script setup>
	const model = defineModel();
</script>

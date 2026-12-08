<template>
	<s-text-field
		v-model="model"
		:placeholder="$t('auth.fields.username')"
		prepend-inner-icon="user"
	/>
</template>

<script setup>
	const model = defineModel();
</script>

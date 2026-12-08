<template>
	<s-mask-input
		v-model="model"
		mask="######"
		:placeholder="$t('auth.fields.code')"
		prepend-inner-icon="textbox"
	/>
</template>

<script setup>
	const model = defineModel();
</script>

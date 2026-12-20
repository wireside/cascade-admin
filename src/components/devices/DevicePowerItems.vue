<template>
	<v-list-item v-for="action in actions" :key="action" :title="t(`power.${action}`)" :prepend-icon="icons[action]" @click="emit('action', action)" />
</template>

<script setup>
	import { computed } from "vue";
	import { useI18n } from "vue-i18n";

	const props = defineProps({ single: Boolean });
	const emit = defineEmits(["action"]);
	const { t } = useI18n();
	const icons = { wake: "lightning", shutdown: "stop", restart: "arrow-clockwise", logOff: "sign-out", refreshMac: "identification-card" };
	const actions = computed(() => props.single ? Object.keys(icons) : Object.keys(icons).slice(0, -1));
</script>

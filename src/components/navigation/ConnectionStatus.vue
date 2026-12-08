<template>
	<span v-if="catalog.mode" role="status" class="d-inline-flex align-center ga-1 text-caption text-no-wrap">
		<span class="connection-status__dot" :class="`bg-${modeColors[catalog.mode]}`" aria-hidden="true" />
		{{ $t(`connection.${catalog.mode}`) }}
	</span>
</template>

<script setup>
	import { onMounted, watch } from "vue";
	import { useTimeoutPoll } from "@vueuse/core";
	import { useRouter } from "vue-router";
	import { useAuthStore } from "@/store/auth";
	import { useDeviceCatalogStore } from "@/store/deviceCatalog";

	const props = defineProps({ monitor: { type: Boolean, default: true } });
	const catalog = useDeviceCatalogStore();
	const auth = useAuthStore();
	const router = useRouter();
	const modeColors = { primary: "primary", fallback: "warning", offline: "error" };
	let refreshing = false;

	async function refresh() {
		if (!props.monitor || !auth.isAuthenticated || refreshing) return;
		refreshing = true;
		try {
			if (auth.offline) {
				await auth.bootstrap();
				if (!auth.offline) {
					await router.replace("/auth");
					return;
				}
			}
			await catalog.refreshAvailability();
		} finally {
			refreshing = false;
		}
	}

	onMounted(refresh);
	useTimeoutPoll(refresh, 5000);
	watch(() => props.monitor, active => { if (active) void refresh(); });
	watch(() => auth.user?.id, () => {
		if (!props.monitor) return;
		catalog.reset();
		void refresh();
	});
</script>

<style scoped lang="scss">
	.connection-status__dot {
		width: 6px;
		height: 6px;
		border-radius: 50%;
		transform: translate(-1px, 1px);
	}
</style>

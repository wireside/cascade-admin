<template>
	<slot :label="label" :tone="tone">
		<span v-if="label" role="status" class="d-inline-flex align-center ga-1 text-caption text-no-wrap">
			<span class="connection-status__dot" :class="`bg-${tone}`" aria-hidden="true" />
			{{ label }}
		</span>
	</slot>
</template>

<script setup>
	import { computed, onMounted, watch } from "vue";
	import { useTimeoutPoll } from "@vueuse/core";
	import { useI18n } from "vue-i18n";
	import { useRouter } from "vue-router";
	import { useAuthStore } from "@/store/auth";
	import { useDeviceCatalogStore } from "@/store/deviceCatalog";

	const props = defineProps({ monitor: { type: Boolean, default: true } });
	const catalog = useDeviceCatalogStore();
	const auth = useAuthStore();
	const router = useRouter();
	const { t } = useI18n();
	const modeColors = { primary: "success", fallback: "warning", offline: "error" };
	const label = computed(() => catalog.connectionMode ? t(`connection.${catalog.connectionMode}`) : undefined);
	const tone = computed(() => modeColors[catalog.connectionMode]);
	let refreshing = false;

	async function refresh() {
		if (!props.monitor || !auth.isAuthenticated || refreshing) return;
		refreshing = true;
		try {
			await auth.bootstrap();
			if (!auth.isAuthenticated) {
				await router.replace("/auth");
				return;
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

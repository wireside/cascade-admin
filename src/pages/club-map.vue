<template>
	<div class="d-flex flex-column ga-4 h-100">
		<teleport v-if="clubSelectorTarget && catalog.locations.length" :to="clubSelectorTarget">
			<v-select :model-value="catalog.locationId" :items="catalog.locations" item-title="title" item-value="id"
				:label="t('devices.club')" density="compact" hide-details :disabled="editing || catalog.loading"
				@update:model-value="catalog.loadLocation($event)" />
		</teleport>
		<v-alert v-if="catalog.error || mapError" type="error" variant="tonal" density="compact">
			{{ catalog.error ? t(catalog.error) : t(`clubMap.${mapError}`) }}
		</v-alert>
		<v-alert v-if="catalog.centralLoginRequired" type="info" variant="tonal" density="compact">
			{{ t('connection.signIn') }}
			<v-btn to="/auth?central=1" variant="text" size="small">{{ t('connection.signInAction') }}</v-btn>
		</v-alert>
		<club-layout v-model:editing="editing" :plan="plan" :groups="catalog.bootcamps" :can-edit="canEdit"
			:save-plan="savePlan" :reset-plan="resetPlan" @device-click="openDeviceDetails" />

		<devices-details-panel
			v-model:modal-open="detailsPanelOpen"
			:device="selectedDevice"
			@click-outside="detailsPanelOpen = false"
		/>
	</div>
</template>

<route lang="yaml">
meta:
  layout: default
  title: Карта клуба
  icon: globe
</route>

<script setup>
	import { computed, inject, onMounted, ref, watch } from "vue";
	import { useTimeoutPoll } from "@vueuse/core";
	import { useI18n } from "vue-i18n";
	import { useRouter } from "vue-router";
	import { loadClubMap, reconcileClubMap, saveClubMap } from "@/api/clubMap";
	import { useDeviceCatalogStore } from "@/store/deviceCatalog";
	import { DEFAULT_CLUB_GRID_SIZE } from "@/store/clubLayout";

	const catalog = useDeviceCatalogStore();
	const auth = useAuthStore();
	const router = useRouter();
	const { t } = useI18n();
	const clubSelectorTarget = inject("clubSelectorTarget", null);
	const editing = ref(false), detailsPanelOpen = ref(false), selectedId = ref(null);
	const mapError = ref(""), loadedClub = ref(""), serverPlan = ref(null), pending = ref(false);
	const emptyPlan = { gridSize: DEFAULT_CLUB_GRID_SIZE, elements: [] };
	let saving = false;
	let mapRequest;
	const selectedDevice = computed(() => catalog.getDeviceById(selectedId.value));
	const plan = computed(() => {
		if (catalog.mode === "offline" || loadedClub.value !== catalog.locationId) return emptyPlan;
		try { return reconcileClubMap(serverPlan.value, catalog.devices); }
		catch { return serverPlan.value ?? emptyPlan; }
	});
	const canEdit = computed(() => Boolean(loadedClub.value && loadedClub.value === catalog.locationId &&
		!catalog.loading && !catalog.centralLoginRequired && catalog.mode !== "offline" && (!pending.value || catalog.usingAdmin)));

	onMounted(() => {
		catalog.loadLocalBookings(auth.user?.id);
		void catalog.initialize();
	});
	watch(() => auth.user?.id, userId => {
		catalog.reset();
		catalog.loadLocalBookings(userId);
		void catalog.initialize();
	});
	watch(() => catalog.locationId, () => {
		editing.value = detailsPanelOpen.value = false;
		selectedId.value = null;
		serverPlan.value = null;
		loadedClub.value = "";
		pending.value = false;
		mapError.value = "";
	}, { flush: "sync" });

	watch(() => [catalog.locationId, catalog.mode, catalog.loading], ([id, mode, loading], _, onCleanup) => {
		onCleanup(() => mapRequest?.abort());
		if (id && mode && mode !== "offline" && !loading && !saving) void readPlan();
	}, { immediate: true });

	useTimeoutPoll(async () => {
		if (saving) return;
		const wasOffline = auth.offline;
		if (wasOffline) await auth.bootstrap();
		if (wasOffline && !auth.offline) {
			await router.replace("/auth");
			return;
		}
		await catalog.refreshAvailability();
		if (catalog.mode === "primary" && pending.value && !catalog.loading) await readPlan();
	}, 5000);

	async function readPlan() {
		mapRequest?.abort();
		const request = mapRequest = new AbortController();
		const id = catalog.locationId;
		const wasLoaded = loadedClub.value === id;
		try {
			const result = await loadClubMap(id, catalog.usingAdmin, pending.value, request.signal);
			if (request.signal.aborted || saving || catalog.locationId !== id) return;
			serverPlan.value = result.plan;
			pending.value = result.pending;
			loadedClub.value = id;
			if (mapError.value === "planLoad") mapError.value = "";
		} catch {
			if (!request.signal.aborted && !wasLoaded) mapError.value = "planLoad";
		}
	}

	async function savePlan(draft) {
		if (!canEdit.value || saving) return false;
		const id = catalog.locationId;
		mapRequest?.abort();
		saving = true;
		mapError.value = "";
		try {
			const result = await saveClubMap(id, draft, catalog.usingAdmin);
			if (catalog.locationId !== id) return false;
			serverPlan.value = result.plan;
			pending.value = result.pending;
			return true;
		} catch {
			mapError.value = "planSave";
			return false;
		} finally { saving = false; }
	}

	async function resetPlan(draft) {
		const id = catalog.locationId;
		mapError.value = "";
		await catalog.loadLocation(id);
		if (catalog.locationId !== id || catalog.error || catalog.mode === "offline") return null;
		try { return reconcileClubMap(draft, catalog.devices, true); }
		catch { mapError.value = "planCapacity"; return null; }
	}

	function openDeviceDetails(id) {
		selectedId.value = id;
		detailsPanelOpen.value = Boolean(selectedDevice.value);
	}
	watch(() => [detailsPanelOpen.value, selectedId.value, catalog.mode, catalog.loading], ([open, id, mode, loading], _, onCleanup) => {
		if (!open || !id || mode === "offline" || loading) return;
		const request = new AbortController();
		onCleanup(() => request.abort());
		catalog.loadDetails(id, request.signal).catch(() => {
			if (!request.signal.aborted) mapError.value = "deviceDetails";
		});
	});
</script>

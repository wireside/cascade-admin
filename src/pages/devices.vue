<template>
	<div class="d-flex flex-column ga-4">
		<teleport v-if="clubSelectorTarget && store.locations.length" :to="clubSelectorTarget">
			<v-select :model-value="store.locationId" :items="store.locations" item-title="title" item-value="id"
				:label="t('devices.club')" density="compact" hide-details :disabled="store.loading || store.saving || formOpen || actionOpen || sessionDevice || powerSelection"
				@update:model-value="selectClub" />
		</teleport>
		<v-alert v-if="store.error && !formOpen && !actionOpen" type="error" variant="tonal" density="compact" closable @click:close="store.error = ''">
			{{ t(store.error) }}
			<v-btn variant="text" size="small" @click="store.initialize()">{{ $t('diagnostics.refresh') }}</v-btn>
		</v-alert>
		<v-progress-linear v-if="store.loading" indeterminate />
		<v-alert v-if="store.centralLoginRequired" type="info" variant="tonal" density="compact">
			{{ t('connection.signIn') }}
			<v-btn to="/auth?central=1" variant="text" size="small">{{ t('connection.signInAction') }}</v-btn>
		</v-alert>
		<devices-toolbar
			v-model:filter="deviceFilter"
			v-model:editing="editing"
			:selection="selected"
			@create-group="openForm('group')"
			@create-device="openForm('device')"
			@move="moveSelected"
			@power="openPower($event, selected)"
			@clear-selection="clearSelection()"
		/>

		<div class="devices-page__body" :class="{ 'devices-page__body--details': detailsDevice }">
			<section class="devices-page__groups d-flex flex-column ga-4">
				<devices-section-panel
					ref="sections"
					v-model:selection="selected"
					:filter="deviceFilter"
					:editing="editing"
					@selection-change="onSelectionChange"
					@show-details="detailsId = $event.id"
					@device-action="applyDeviceAction($event.action, $event.row.id)"
					@group-power="openGroupPower"
				/>
			</section>
			<devices-details-panel
				v-if="detailsDevice"
				:device="detailsDevice"
				inline
				modal-open
				class="devices-page__details"
				@update:modal-open="detailsId = null"
				:allow-power="store.mode === 'primary' && !store.loading && !store.saving"
				@action="openPower(detailPowerActions[$event], [detailsDevice])"
			/>
		</div>

		<v-dialog v-model="formOpen" :persistent="store.saving" max-width="440">
			<v-card color="menu" rounded="xl">
				<v-form @submit.prevent="submitForm">
					<v-card-title>{{ t(formKind === "group" ? "devices.createGroup" : "devices.addDevice") }}</v-card-title>
					<v-card-text>
						<v-alert v-if="store.error" type="error" variant="tonal" density="compact" class="mb-3">{{ t(store.error) }}</v-alert>
						<v-select v-if="formKind === 'device'" v-model="fingerprint" :items="store.unregisteredClients"
							item-title="clientName" item-value="fingerprint" :label="$t('devices.connectedDevice')"
							@update:model-value="selectClient" />
						<v-text-field
							v-model="name"
							:label="t(formKind === 'group' ? 'devices.groupName' : 'devices.deviceName')"
							:maxlength="formKind === 'group' ? 32 : 64"
							:error-messages="formKind === 'group' && name && groupNameError ? t(groupNameError) : []"
							autofocus
						/>
						<template v-if="formKind === 'device'">
							<v-select v-model="groupId" :items="groupOptions" :label="$t('devices.group')" />
						</template>
					</v-card-text>
					<v-card-actions>
						<v-spacer />
						<v-btn variant="text" @click="formOpen = false">{{ $t('power.cancel') }}</v-btn>
						<v-btn :disabled="!canSubmit" :loading="store.saving" color="primary" class="text-on-primary" type="submit">
							{{ t(formKind === "group" ? "devices.create" : "devices.add") }}
						</v-btn>
					</v-card-actions>
				</v-form>
			</v-card>
		</v-dialog>

		<v-dialog
			v-model="actionOpen"
			:persistent="store.saving"
			max-width="440"
			@after-enter="actionKind === 'remove-device' && cancelDeviceRemoval?.$el.focus()"
		>
			<v-card v-if="actionKind === 'remove-device'" class="devices-page__confirm">
				<h2 class="devices-page__confirm-title ma-0">{{ t("devices.removeTitle", { name: actionDevice?.name }) }}</h2>
				<p class="text-content-secondary ma-0">{{ $t('devices.removeHint') }}</p>
				<v-alert v-if="store.error" type="error" variant="tonal" density="compact">{{ t(store.error) }}</v-alert>
				<div class="devices-page__confirm-actions">
					<v-btn ref="cancelDeviceRemoval" height="36" class="devices-page__subtle-button" @click="actionOpen = false">{{ $t('power.cancel') }}</v-btn>
					<v-btn prepend-icon="trash" color="red" height="36" class="text-device-ink" :loading="store.saving" @click="submitDeviceAction">{{ $t('devices.remove') }}</v-btn>
				</div>
			</v-card>
			<v-card v-else color="menu" rounded="xl">
				<v-form @submit.prevent="submitDeviceAction">
					<v-card-title>{{ t(deviceActions[actionKind]) }}</v-card-title>
					<v-card-text>
						<v-alert v-if="store.error" type="error" variant="tonal" density="compact" class="mb-3">{{ t(store.error) }}</v-alert>
						<v-text-field v-if="actionKind === 'booking'" v-model="actionValue" type="time" :label="$t('devices.bookingTime')" />
						<template v-else-if="actionKind === 'rename'">
							<v-text-field :model-value="actionDevice?.name" :label="$t('devices.oldName')" readonly />
							<v-text-field v-model="actionValue" :label="$t('devices.newName')" maxlength="64" autofocus />
						</template>
						<template v-else>
							<v-select v-model="targetClub" :items="store.locations" item-title="title" item-value="id" :label="$t('devices.club')"
								:disabled="store.usingAdmin || store.saving" />
							<v-select v-model="targetZone" :items="moveGroups" :label="$t('devices.group')" :loading="loadingZones"
								:disabled="loadingZones || store.saving" />
						</template>
					</v-card-text>
					<v-card-actions>
						<v-spacer />
						<v-btn autofocus variant="text" @click="actionOpen = false">{{ $t('power.cancel') }}</v-btn>
						<v-btn :disabled="!canSaveAction" :loading="store.saving" color="primary" class="text-on-primary" type="submit">{{ $t('devices.save') }}</v-btn>
					</v-card-actions>
				</v-form>
			</v-card>
		</v-dialog>
		<device-session-dialog v-if="sessionDevice" :device="sessionDevice" :finish="finishSession" @close="sessionDeviceId = null" />
		<device-power-dialog v-if="powerSelection" :selection="powerSelection" @close="powerSelection = null" @executed="refreshAfterPower" />
	</div>
</template>

<route lang="yaml">
meta:
  layout: default
  title: Устройства
  icon: sidebar
</route>

<script setup>
	import { inject, onMounted, ref, watch } from "vue";
	import { useTimeoutPoll } from "@vueuse/core";
	import { useI18n } from "vue-i18n";
	import { useRouter } from "vue-router";
	import { devicesApi } from "@/api/devices";
	import DevicePowerDialog from "@/components/devices/DevicePowerDialog.vue";
	import DeviceSessionDialog from "@/components/devices/DeviceSessionDialog.vue";
	import { useDeviceCatalogStore } from "@/store/deviceCatalog";
	import { UNGROUPED_ID, deviceGroupTitle } from "@/store/devices";

	const store = useDeviceCatalogStore();
	const authStore = useAuthStore();
	const router = useRouter();
	const { t } = useI18n();
	const clubSelectorTarget = inject("clubSelectorTarget", null);
	const sections = ref(null);
	const cancelDeviceRemoval = ref(null);
	let deviceFilter = $ref("all");
	let editing = $ref(false);
	let selected = $ref([]);
	let detailsId = $ref(null);
	const detailsDevice = $computed(() => detailsId && store.getDeviceById(detailsId));
	let sessionDeviceId = $ref(null);
	let finishSession = $ref(false);
	const sessionDevice = $computed(() => sessionDeviceId && store.getDeviceById(sessionDeviceId));
	let powerSelection = $ref(null);
	const detailPowerActions = { reboot: "restart", "power-on": "wake", "power-off": "shutdown" };
	const powerActions = ["wake", "shutdown", "restart", "logOff", "refreshMac"];
	let formOpen = $ref(false);
	let formKind = $ref("group");
	let name = $ref("");
	let fingerprint = $ref("");
	let groupId = $ref(UNGROUPED_ID);
	const groupNameError = $computed(() => store.validateGroupTitle(name));
	const canSubmit = $computed(() => formKind === "group" ? !groupNameError : Boolean(fingerprint && name.trim()));
	const groupOptions = $computed(() => [
		{ title: t("devices.ungrouped"), value: UNGROUPED_ID },
		...store.bootcamps.filter(group => group.id !== UNGROUPED_ID).map(group => ({ title: deviceGroupTitle(group), value: group.id })),
	]);
	let actionOpen = $ref(false);
	let actionKind = $ref("");
	let actionValue = $ref("");
	let actionDeviceId = $ref(null);
	let targetClub = $ref("");
	let targetZone = $ref(UNGROUPED_ID);
	let targetZones = $ref([]);
	let loadingZones = $ref(false);
	let zonesReady = $ref(false);
	const actionDevice = $computed(() => store.getDeviceById(actionDeviceId));
	const deviceActions = { booking: "devices.booking", rename: "devices.rename", move: "devices.moveDevice", "remove-device": "devices.remove" };
	const moveGroups = $computed(() => [
		{ title: t("devices.ungrouped"), value: UNGROUPED_ID },
		...targetZones.map(zone => ({ title: zone.name, value: zone.id })),
	]);
	const canSaveAction = $computed(() => {
		if (actionKind === "booking") return Boolean(actionValue);
		if (actionKind === "rename") return Boolean(actionValue.trim() && actionValue.trim() !== actionDevice?.name);
		return Boolean(targetClub && zonesReady && !loadingZones && !store.centralLoginRequired &&
			(store.mode === "primary" || store.usingAdmin && targetClub === store.locationId));
	});

	useEventListener("keydown", event => {
		if (event.key === "Escape" && !event.defaultPrevented && !formOpen && !actionOpen && !sessionDevice && !powerSelection && !document.querySelector(".v-menu.v-overlay--active")) {
			editing = false;
		}
	});

	onMounted(() => {
		store.loadLocalBookings(authStore.user?.id);
		void store.initialize();
	});
	useTimeoutPoll(async () => {
		await authStore.bootstrap();
		if (!authStore.isAuthenticated) {
			await router.replace("/auth");
			return;
		}
		await store.refreshAvailability();
	}, 5000);
	watch(() => authStore.user?.id, userId => {
		store.reset();
		store.loadLocalBookings(userId);
		clearSelection();
		void store.initialize();
	});
	watch(() => store.locationId, () => clearSelection());

	async function selectClub(id) {
		clearSelection();
		deviceFilter = "all";
		await store.loadLocation(id);
	}

	function openForm(kind) {
		if (store.mode !== "primary") return;
		store.error = "";
		formKind = kind;
		name = "";
		fingerprint = "";
		groupId = UNGROUPED_ID;
		formOpen = true;
	}

	function selectClient(value) {
		name = store.unregisteredClients.find(client => client.fingerprint === value)?.clientName ?? "";
	}

	async function submitForm() {
		if (!canSubmit) return;
		const saved = formKind === "group" ? await store.createGroup(name) : await store.registerDevice(fingerprint, name, groupId === UNGROUPED_ID ? null : groupId);
		if (!saved) return;
		deviceFilter = "all";
		formOpen = false;
	}

	function onSelectionChange(rows) {
		detailsId = rows.length === 1 ? rows[0].id : null;
	}

	function clearSelection() {
		sections.value?.clearSelection();
		detailsId = null;
	}

	async function moveSelected(targetId) {
		const [device] = selected;
		if (selected.length !== 1) return;
		if (await store.moveDevice(device.id, store.locationId, targetId === UNGROUPED_ID ? null : targetId)) clearSelection();
	}

	function applyDeviceAction(action, id) {
		const device = store.getDeviceById(id);
		if (!device || store.loading || store.saving) return;
		if (action === "cancel-booking") {
			store.setLocalBooking(id, "");
			return;
		}
		if (action === "session" || action === "end-session") {
			sessionDeviceId = id;
			finishSession = action === "end-session";
			return;
		}
		if (powerActions.includes(action)) {
			openPower(action, [device]);
			return;
		}
		if (!Object.hasOwn(deviceActions, action)) return;
		if (action !== "booking" && (store.centralLoginRequired || store.mode === "offline" ||
			store.usingAdmin && action !== "rename" && action !== "move")) return;
		store.error = "";
		actionKind = action;
		actionDeviceId = id;
		actionValue = action === "booking" ? device.nextBookingTime ?? "" : device.name;
		targetClub = store.locationId;
		targetZones = store.zones;
		loadingZones = false;
		zonesReady = true;
		targetZone = device.zoneId ?? UNGROUPED_ID;
		actionOpen = true;
	}

	function openPower(action, devices, zoneId) {
		if (!action || !store.locationId || store.mode !== "primary" || store.saving || store.loading || powerSelection) return;
		const deviceIds = [...new Set(devices.filter(device => device && store.getDeviceById(device.id)).map(device => device.id))];
		if (deviceIds.length) powerSelection = { locationId: store.locationId, zoneId, deviceIds, action };
	}

	function openGroupPower(action, section) {
		const group = store.bootcamps.find(group => group.id === section.id);
		if (group) openPower(action, group.devices, group.id === UNGROUPED_ID ? undefined : group.id);
	}

	async function refreshAfterPower(results) {
		if (powerSelection?.action === "refreshMac" && Array.isArray(results) && results.some(result => result?.message === "DevicePower.WakeMacSaved")) {
			await store.loadLocation();
		} else await store.refreshConnections();
	}

	watch(() => [actionOpen, targetClub], async ([open, id], [wasOpen], onCleanup) => {
		if (!open || !wasOpen || actionKind !== "move") return;
		let current = true;
		onCleanup(() => { current = false; });
		store.error = "";
		targetZone = UNGROUPED_ID;
		targetZones = [];
		zonesReady = false;
		if (store.usingAdmin) {
			if (id === store.locationId) {
				targetZones = store.zones;
				zonesReady = true;
			}
			loadingZones = false;
			return;
		}
		loadingZones = true;
		try {
			const zones = await devicesApi.zones(id);
			if (current) {
				targetZones = zones;
				zonesReady = true;
			}
		} catch {
			if (current) store.error = "devices.loadGroupsFailed";
		} finally {
			if (current) loadingZones = false;
		}
	});

	async function submitDeviceAction() {
		if (!actionDevice || actionKind !== "remove-device" && !canSaveAction) return;
		const id = actionDevice.id;
		if (actionKind === "booking") {
			if (store.setLocalBooking(id, actionValue)) actionOpen = false;
			return;
		}
		const saved = actionKind === "remove-device" ? await store.removeDevice(id)
			: actionKind === "rename" ? await store.renameDevice(id, actionValue)
			: await store.moveDevice(id, targetClub, targetZone === UNGROUPED_ID ? null : targetZone);
		if (!saved) return;
		actionOpen = false;
		clearSelection();
	}

	watch(() => [detailsDevice?.id, store.loading], ([id, loading], _, onCleanup) => {
		if (!id || loading) return;
		const request = new AbortController();
		onCleanup(() => request.abort());
		store.loadDetails(id, request.signal).catch(() => {
			if (!request.signal.aborted) store.error = "devices.loadDetailsFailed";
		});
	});
</script>

<style scoped lang="scss">
	.devices-page__body {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 16px;
		align-items: start;

		&--details {
			grid-template-columns: minmax(0, 1fr) 320px;

			@media (max-width: 1100px) {
				grid-template-columns: minmax(0, 1fr);

				> :last-child { grid-row: 1; }
			}
		}
	}

	.devices-page__confirm {
		padding: 18px;
		border-radius: 16px;
		background: rgba(var(--v-theme-menu), 0.94);
		backdrop-filter: blur(20px);
		font-size: 14px;
		line-height: 20px;
	}

	.devices-page__confirm-title {
		margin-bottom: 8px !important;
		font-size: 16px;
		line-height: 24px;
		font-weight: 600;
	}

	.devices-page__confirm-actions {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 12px;
		margin-top: 24px;

		@media (max-width: 400px) { grid-template-columns: 1fr; }
	}

	.devices-page__subtle-button {
		background: rgba(var(--v-theme-white), 0.102) !important;
		color: rgb(var(--v-theme-white)) !important;
	}

	.devices-page__groups { min-width: 0; }

	@media (min-width: 1101px) {
		.devices-page__details { position: sticky; top: 0; }
	}
</style>

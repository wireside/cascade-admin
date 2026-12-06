<template>
	<div class="d-flex flex-column ga-4">
		<teleport v-if="clubSelectorTarget && store.locations.length" :to="clubSelectorTarget">
			<v-select :model-value="store.locationId" :items="store.locations" item-title="title" item-value="id"
				label="Клуб" density="compact" hide-details :disabled="store.loading || store.saving || formOpen || actionOpen"
				@update:model-value="selectClub" />
		</teleport>
		<v-alert v-if="store.error && !formOpen && !actionOpen" type="error" variant="tonal" density="compact" closable @click:close="store.error = ''">
			{{ store.error }}
			<v-btn variant="text" size="small" @click="store.initialize()">Обновить</v-btn>
		</v-alert>
		<v-progress-linear v-if="store.loading" indeterminate />
		<devices-toolbar
			v-model:filter="deviceFilter"
			v-model:editing="editing"
			:selection="selected"
			@create-group="openForm('group')"
			@create-device="openForm('device')"
			@move="moveSelected"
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
				/>
			</section>
			<devices-details-panel
				v-if="detailsDevice"
				:device="detailsDevice"
				inline
				modal-open
				class="devices-page__details"
				@update:modal-open="detailsId = null"
				:allow-power="false"
			/>
		</div>

		<v-dialog v-model="formOpen" :persistent="store.saving" max-width="440">
			<v-card color="menu" rounded="xl">
				<v-form @submit.prevent="submitForm">
					<v-card-title>{{ formKind === "group" ? "Создать группу" : "Добавить устройство" }}</v-card-title>
					<v-card-text>
						<v-alert v-if="store.error" type="error" variant="tonal" density="compact" class="mb-3">{{ store.error }}</v-alert>
						<v-select v-if="formKind === 'device'" v-model="fingerprint" :items="store.unregisteredClients"
							item-title="clientName" item-value="fingerprint" label="Подключённое устройство"
							@update:model-value="selectClient" />
						<v-text-field
							v-model="name"
							:label="formKind === 'group' ? 'Название группы' : 'Название устройства'"
							:maxlength="formKind === 'group' ? 32 : 64"
							:error-messages="formKind === 'group' && name ? groupNameError : []"
							autofocus
						/>
						<template v-if="formKind === 'device'">
							<v-select v-model="groupId" :items="groupOptions" label="Группа" />
						</template>
					</v-card-text>
					<v-card-actions>
						<v-spacer />
						<v-btn variant="text" @click="formOpen = false">Отмена</v-btn>
						<v-btn :disabled="!canSubmit" :loading="store.saving" color="primary" class="text-on-primary" type="submit">
							{{ formKind === "group" ? "Создать" : "Добавить" }}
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
				<h2 class="devices-page__confirm-title ma-0">Удалить устройство «{{ actionDevice?.name }}»?</h2>
				<p class="text-content-secondary ma-0">Данные устройства будут удалены.</p>
				<v-alert v-if="store.error" type="error" variant="tonal" density="compact">{{ store.error }}</v-alert>
				<div class="devices-page__confirm-actions">
					<v-btn ref="cancelDeviceRemoval" height="36" class="devices-page__subtle-button" @click="actionOpen = false">Отмена</v-btn>
					<v-btn prepend-icon="trash" color="red" height="36" class="text-device-ink" :loading="store.saving" @click="submitDeviceAction">Удалить устройство</v-btn>
				</div>
			</v-card>
			<v-card v-else color="menu" rounded="xl">
				<v-form @submit.prevent="submitDeviceAction">
					<v-card-title>{{ deviceActions[actionKind] }}</v-card-title>
					<v-card-text>
						<v-alert v-if="store.error" type="error" variant="tonal" density="compact" class="mb-3">{{ store.error }}</v-alert>
						<template v-if="actionKind === 'rename'">
							<v-text-field :model-value="actionDevice?.name" label="Старое имя" readonly />
							<v-text-field v-model="actionValue" label="Новое имя" maxlength="64" autofocus />
						</template>
						<template v-else>
							<v-select v-model="targetClub" :items="store.locations" item-title="title" item-value="id" label="Клуб"
								:disabled="store.saving" />
							<v-select v-model="targetZone" :items="moveGroups" label="Группа" :loading="loadingZones"
								:disabled="loadingZones || store.saving" />
						</template>
					</v-card-text>
					<v-card-actions>
						<v-spacer />
						<v-btn autofocus variant="text" @click="actionOpen = false">Отмена</v-btn>
						<v-btn :disabled="!canSaveAction" :loading="store.saving" color="primary" class="text-on-primary" type="submit">Сохранить</v-btn>
					</v-card-actions>
				</v-form>
			</v-card>
		</v-dialog>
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
	import { devicesApi } from "@/api/devices";
	import { useDeviceCatalogStore } from "@/store/deviceCatalog";
	import { UNGROUPED_ID, deviceGroupTitle } from "@/store/devices";

	const store = useDeviceCatalogStore();
	const clubSelectorTarget = inject("clubSelectorTarget", null);
	const sections = ref(null);
	const cancelDeviceRemoval = ref(null);
	let deviceFilter = $ref("all");
	let editing = $ref(false);
	let selected = $ref([]);
	let detailsId = $ref(null);
	const detailsDevice = $computed(() => detailsId && store.getDeviceById(detailsId));
	let formOpen = $ref(false);
	let formKind = $ref("group");
	let name = $ref("");
	let fingerprint = $ref("");
	let groupId = $ref(UNGROUPED_ID);
	const groupNameError = $computed(() => store.validateGroupTitle(name));
	const canSubmit = $computed(() => formKind === "group" ? !groupNameError : Boolean(fingerprint && name.trim()));
	const groupOptions = $computed(() => [
		{ title: "Без группы", value: UNGROUPED_ID },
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
	const deviceActions = { rename: "Переименование", move: "Переместить устройство", "remove-device": "Удалить устройство" };
	const moveGroups = $computed(() => [
		{ title: "Без группы", value: UNGROUPED_ID },
		...targetZones.map(zone => ({ title: zone.name, value: zone.id })),
	]);
	const canSaveAction = $computed(() => actionKind === "rename"
		? Boolean(actionValue.trim() && actionValue.trim() !== actionDevice?.name)
		: Boolean(targetClub && zonesReady && !loadingZones));

	useEventListener("keydown", event => {
		if (event.key === "Escape" && !event.defaultPrevented && !formOpen && !actionOpen && !document.querySelector(".v-menu.v-overlay--active")) {
			editing = false;
		}
	});

	onMounted(() => store.initialize());

	async function selectClub(id) {
		clearSelection();
		deviceFilter = "all";
		await store.loadLocation(id);
	}

	function openForm(kind) {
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
		if (!device || !Object.hasOwn(deviceActions, action)) return;
		store.error = "";
		actionKind = action;
		actionDeviceId = id;
		actionValue = device.name;
		targetClub = store.locationId;
		targetZones = store.zones;
		loadingZones = false;
		zonesReady = true;
		targetZone = device.zoneId ?? UNGROUPED_ID;
		actionOpen = true;
	}

	watch(() => [actionOpen, targetClub], async ([open, id], [wasOpen], onCleanup) => {
		if (!open || !wasOpen || actionKind !== "move") return;
		let current = true;
		onCleanup(() => { current = false; });
		store.error = "";
		targetZone = UNGROUPED_ID;
		targetZones = [];
		zonesReady = false;
		loadingZones = true;
		try {
			const zones = await devicesApi.zones(id);
			if (current) {
				targetZones = zones;
				zonesReady = true;
			}
		} catch {
			if (current) store.error = "Не удалось загрузить группы клуба.";
		} finally {
			if (current) loadingZones = false;
		}
	});

	async function submitDeviceAction() {
		if (!actionDevice || actionKind !== "remove-device" && !canSaveAction) return;
		const id = actionDevice.id;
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
			if (!request.signal.aborted) store.error = "Не удалось загрузить информацию о ПК.";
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

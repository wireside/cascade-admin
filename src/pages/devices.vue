<template>
	<div class="d-flex flex-column ga-4">
		<devices-toolbar
			v-model:filter="deviceFilter"
			v-model:editing="editing"
			:selection="selected"
			@create-group="openForm('group')"
			@create-device="openForm('device')"
			@move="moveSelected"
			@power="applyToSelected"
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
					@remove-group="requestRemoval"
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
				@action="applyDeviceAction($event, detailsId)"
			/>
		</div>

		<v-dialog v-model="formOpen" max-width="440">
			<v-card color="menu" rounded="xl">
				<v-form @submit.prevent="submitForm">
					<v-card-title>{{ formKind === "group" ? "Создать группу" : "Добавить устройство" }}</v-card-title>
					<v-card-text>
						<v-text-field
							v-model="name"
							:label="formKind === 'group' ? 'Название группы' : 'Название устройства'"
							:maxlength="formKind === 'group' ? 32 : 64"
							:error-messages="formKind === 'group' && name ? groupNameError : []"
							autofocus
						/>
						<template v-if="formKind === 'device'">
							<v-select v-model="deviceType" :items="deviceTypes" label="Тип устройства" />
							<v-select v-model="groupId" :items="groupOptions" label="Группа" />
						</template>
					</v-card-text>
					<v-card-actions>
						<v-spacer />
						<v-btn variant="text" @click="formOpen = false">Отмена</v-btn>
						<v-btn :disabled="!canSubmit" color="primary" class="text-on-primary" type="submit">
							{{ formKind === "group" ? "Создать" : "Добавить" }}
						</v-btn>
					</v-card-actions>
				</v-form>
			</v-card>
		</v-dialog>

		<v-dialog
			:model-value="Boolean(groupToRemove)"
			max-width="440"
			aria-labelledby="device-group-delete-title"
			@update:model-value="!$event && (groupToRemove = null)"
			@after-enter="cancelGroupRemoval?.$el.focus()"
		>
			<v-card v-if="groupToRemove" class="devices-page__confirm">
				<h2 id="device-group-delete-title" class="devices-page__confirm-title ma-0">Удалить группу «{{ groupToRemove.title }}»?</h2>
				<p class="text-content-secondary ma-0">
					{{ formatDeviceCount(groupToRemove.devices.length) }} {{ groupToRemove.devices.length === 1 ? "перейдёт" : "перейдут" }} в «Без группы». Сами устройства, их брони{{ removalSessionCount ? ` и ${formatSessionCount(removalSessionCount, true)}` : "" }} не затрагиваются.
				</p>
				<div class="devices-page__confirm-actions">
					<v-btn ref="cancelGroupRemoval" height="36" class="devices-page__subtle-button" @click="groupToRemove = null">Отмена</v-btn>
					<v-btn prepend-icon="trash" color="red" height="36" class="text-device-ink" @click="removeGroup(groupToRemove)">Удалить группу</v-btn>
				</div>
			</v-card>
		</v-dialog>

		<v-dialog
			v-model="actionOpen"
			max-width="440"
			@after-enter="actionKind === 'remove-device' && cancelDeviceRemoval?.$el.focus()"
		>
			<v-card v-if="actionKind === 'remove-device'" class="devices-page__confirm">
				<h2 class="devices-page__confirm-title ma-0">Удалить устройство «{{ actionDevice?.name }}»?</h2>
				<p class="text-content-secondary ma-0">Данные устройства будут удалены.</p>
				<div class="devices-page__confirm-actions">
					<v-btn ref="cancelDeviceRemoval" height="36" class="devices-page__subtle-button" @click="actionOpen = false">Отмена</v-btn>
					<v-btn prepend-icon="trash" color="red" height="36" class="text-device-ink" @click="submitDeviceAction">Удалить устройство</v-btn>
				</div>
			</v-card>
			<v-card v-else color="menu" rounded="xl">
				<v-form @submit.prevent="submitDeviceAction">
					<v-card-title>{{ deviceActions[actionKind] }}</v-card-title>
					<v-card-text>
						<v-text-field v-if="actionKind === 'booking'" v-model="actionValue" type="time" label="Время бронирования" />
						<v-text-field v-else-if="actionKind === 'tariff'" v-model="actionValue" label="Тариф" maxlength="64" />
						<v-select v-else-if="actionKind === 'transfer-session'" v-model="actionValue" :items="transferTargets" label="Свободное устройство" />
					</v-card-text>
					<v-card-actions>
						<v-spacer />
						<v-btn autofocus variant="text" @click="actionOpen = false">Отмена</v-btn>
						<v-btn :disabled="!actionValue?.trim()" color="primary" class="text-on-primary" type="submit">Сохранить</v-btn>
					</v-card-actions>
				</v-form>
			</v-card>
		</v-dialog>

		<v-snackbar v-model="undoOpen" :timeout="-1" location="bottom center" color="menu" class="devices-page__undo">
			<div class="d-flex align-center ga-3">
				<v-icon icon="trash" color="caption" size="16" />
				<div class="devices-page__undo-copy">
					<div class="font-weight-semibold text-truncate" :title="removedTitle">Группа «{{ removedTitle }}» удалена</div>
					<div v-if="removedCount" class="text-caption text-content-secondary text-truncate">
						{{ formatDeviceCount(removedCount) }} {{ removedCount === 1 ? "перенесено" : "перенесены" }} в «Без группы»
					</div>
				</div>
			</div>
			<template #actions>
				<span class="text-no-wrap text-secondary text-caption mr-2">{{ undoSeconds }} с</span>
				<v-btn prepend-icon="arrow-clockwise" height="28" class="devices-page__subtle-button" @click="undoRemoval">Отменить</v-btn>
			</template>
		</v-snackbar>
	</div>
</template>

<route lang="yaml">
meta:
  layout: default
  title: Устройства
  icon: sidebar
</route>

<script setup>
	import { DEVICE_TYPE, UNGROUPED_ID, deviceGroupTitle } from "@/store/devices";
	import { deviceClientName, devicePowerState, deviceText, deviceTime, formatDeviceCount, formatSessionCount, hasDeviceSession } from "@/utils/device";

	const store = useDevicesStore();
	const sections = ref(null);
	const cancelGroupRemoval = ref(null);
	const cancelDeviceRemoval = ref(null);
	let deviceFilter = $ref("all");
	let editing = $ref(false);
	let selected = $ref([]);
	let detailsId = $ref(null);
	const detailsDevice = $computed(() => detailsId && store.getDeviceById(detailsId));
	let formOpen = $ref(false);
	let formKind = $ref("group");
	let name = $ref("");
	let groupId = $ref(UNGROUPED_ID);
	let deviceType = $ref(DEVICE_TYPE.COMPUTER);
	let groupToRemove = $ref(null);
	let undoOpen = $ref(false);
	let undoSeconds = $ref(5);
	let removalTimer;
	let removedGroup = $ref(null);
	const removedTitle = $computed(() => removedGroup && deviceGroupTitle(removedGroup.group));
	const removedCount = $computed(() => removedGroup?.group.devices.length || 0);
	const removalSessionCount = $computed(() => groupToRemove?.devices.filter(hasDeviceSession).length || 0);
	const groupNameError = $computed(() => store.validateGroupTitle(name));
	const canSubmit = $computed(() => Boolean(name.trim()) && (formKind !== "group" || !groupNameError));
	let actionOpen = $ref(false);
	let actionKind = $ref("");
	let actionValue = $ref("");
	let actionDeviceId = $ref(null);
	const actionDevice = $computed(() => store.getDeviceById(actionDeviceId));
	const deviceActions = {
		booking: "Бронирование",
		tariff: "Выбрать тариф",
		"transfer-session": "Пересадить клиента",
		"remove-device": "Удалить устройство",
	};
	const transferTargets = $computed(() => store.devices
		.filter((device) => device.id !== actionDeviceId && !hasDeviceSession(device) && devicePowerState(device) === "on")
		.map((device) => ({ title: device.name, value: device.id })));
	const deviceTypes = [
		{ title: "Компьютер", value: DEVICE_TYPE.COMPUTER },
		{ title: "Консоль", value: DEVICE_TYPE.CONSOLE },
	];
	const groupOptions = $computed(() => [
		{ title: "Без группы", value: UNGROUPED_ID },
		...store.bootcamps.filter((group) => group.id !== UNGROUPED_ID).map((group) => ({ title: deviceGroupTitle(group), value: group.id })),
	]);

	useEventListener("keydown", (event) => {
		if (event.key === "Escape" && !event.defaultPrevented && !formOpen && !actionOpen && !groupToRemove && !document.querySelector(".v-menu.v-overlay--active")) {
			editing = false;
		}
	});

	function openForm(kind) {
		formKind = kind;
		name = "";
		deviceType = DEVICE_TYPE.COMPUTER;
		groupId = UNGROUPED_ID;
		formOpen = true;
	}

	function submitForm() {
		if (!canSubmit) return;
		if (formKind === "group") store.createGroup(name);
		else store.createDevice(groupId, name, deviceType);
		deviceFilter = "all";
		formOpen = false;
	}

	function onSelectionChange(rows) {
		if (rows.length === 1) detailsId = rows[0].id;
		else if (!rows.some(({ id }) => id === detailsId)) detailsId = null;
	}

	function clearSelection() {
		sections.value?.clearSelection();
		detailsId = null;
	}

	function moveSelected(targetId) {
		store.moveDevices(selected.map(({ id }) => id), targetId);
		clearSelection();
	}

	function requestRemoval(group) {
		if (group.devices.length) groupToRemove = group;
		else removeGroup(group);
	}

	function removeGroup(group) {
		const snapshot = store.removeGroup(group.id);
		groupToRemove = null;
		if (!snapshot) return;
		sections.value?.clearSelection();
		clearInterval(removalTimer);
		removedGroup = snapshot;
		undoSeconds = 5;
		undoOpen = true;
		removalTimer = setInterval(() => {
			undoSeconds -= 1;
			if (undoSeconds <= 0) {
				clearInterval(removalTimer);
				undoOpen = false;
				removedGroup = null;
			}
		}, 1000);
	}

	function undoRemoval() {
		if (removedGroup) store.restoreGroup(removedGroup);
		clearInterval(removalTimer);
		undoOpen = false;
		removedGroup = null;
	}

	function applyToSelected(action) {
		for (const { id } of selected) applyDeviceAction(action, id);
	}

	function submitDeviceAction() {
		if (!actionDevice) return;
		const id = actionDevice.id;
		const value = actionValue?.trim();
		if (actionKind === "remove-device") {
			store.removeDevice(id);
			sections.value?.clearSelection();
		} else if (!value) {
			return;
		} else if (actionKind === "booking") {
			store.updateDevice(id, { booking: { label: "Есть бронь", tone: "blue" }, nextBookingTime: value });
		} else if (actionKind === "tariff") {
			store.updateDevice(id, { tariff: value });
		} else if (actionKind === "transfer-session") {
			if (!transferTargets.some((target) => target.value === value)) return;
			const { session, tariff, start, end } = actionDevice;
			store.updateDevice(value, {
				client: deviceClientName(actionDevice),
				session: session ? { ...session, deviceId: value } : undefined,
				tariff,
				start,
				end,
				status: { label: "В игре", tone: "primary" },
			});
			applyDeviceAction("end-session", id);
		}
		actionOpen = false;
	}

	function applyDeviceAction(action, id) {
		const device = store.getDeviceById(id);
		if (!device) return;
		if (Object.hasOwn(deviceActions, action)) {
			actionKind = action;
			actionDeviceId = id;
			actionValue = action === "booking" ? deviceTime(device.booking?.startAt ?? device.booking?.start ?? device.nextBookingTime).slice(0, 5) : action === "tariff" ? deviceText(device.tariff ?? device.session?.tariff) : "";
			actionOpen = true;
			return;
		}
		if (action === "cancel-booking") {
			store.updateDevice(id, { booking: { label: "Без брони", tone: "secondary" }, nextBookingTime: "" });
		}
		if (action === "shell") store.updateDevice(id, { shellRunning: device.shellRunning === false });
		if (action === "high-access") store.updateDevice(id, { highAccess: !device.highAccess });
		if (action === "power-on" || action === "reboot") {
			store.updateDevice(id, { online: true, status: { label: hasDeviceSession(device) ? "В игре" : "Включён", tone: "primary" } });
		}
		if (action === "power-off") {
			store.updateDevice(id, { online: false, status: { label: "Выключен", tone: "secondary" } });
		}
		if (action === "end-session" || action === "logout") {
			store.updateDevice(id, {
				status: devicePowerState(device) === "on" ? { label: "Включён", tone: "primary" } : device.status,
				session: null,
				client: "",
				tariff: "",
				start: "",
				end: "",
			});
		}
	}

	onBeforeUnmount(() => clearInterval(removalTimer));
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

	.devices-page__undo :deep(.v-snackbar__wrapper) {
		width: min(440px, calc(100vw - 24px));
		min-width: 0;
		border-radius: 16px;
	}

	.devices-page__undo :deep(.v-snackbar__content) {
		min-width: 0;
		padding: 12px 0 12px 16px;
		line-height: 20px;
	}

	.devices-page__undo :deep(.v-snackbar__actions) { margin-inline: 12px; }

	.devices-page__undo-copy { min-width: 0; }

	.devices-page__groups { min-width: 0; }

	@media (min-width: 1101px) {
		.devices-page__details { position: sticky; top: 0; }
	}
</style>

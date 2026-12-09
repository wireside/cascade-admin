<template>
	<div
		v-if="!loading && !devicesStore.error && !sections.length"
		class="pa-8 text-center text-secondary"
	>
		{{ $t('devices.empty') }}
	</div>
	<div
		v-for="section in sections"
		:key="section.id"
		class="devices-section bg-device-group-surface"
	>
		<device-group-header
			v-model:renaming-id="renamingId"
			:group="section"
			:editing="editing"
			:collapsed="isCollapsed(section.id)"
			@toggle="toggleCollapsed(section.id)"
			@power="emit('group-power', $event, section)"
		/>

		<s-collapse v-if="section.rows.length" :expanded="!isCollapsed(section.id)">
			<div class="devices-section-content px-3 pb-3">
				<s-data-table
					v-model="selectedRowsByBootcamp[section.id]"
					:columns="columns"
					:rows="section.rows"
					:active-row-id="contextMenu.show && contextMenu.bootcampId === section.id ? contextMenu.row?.id : null"
					:loading="loading"
					tone="group-01"
					row-height="44"
					selectable
					hover-class="s-data-table__row--hover"
					cell-hover-popup-delay="500"
					:table-height="Math.min(section.rows.length, 5) * 46 + 40"
					@update:model-value="onSelectionChange(section.id, $event)"
					@row-contextmenu="openRowMenu(section.id, $event)"
				>
					<template #cell-name="{ row }">
						<span class="devices-section__name font-weight-semibold" :title="row.name">{{ row.name }}</span>
					</template>
					<template #cell-status="{ row }">
						<s-status
							:label="row.status.label"
							:tone="row.status.tone"
							:style="{ '--device-status-color': `rgb(var(--v-theme-${row.status.tone}))` }"
							class="devices-section__status"
						/>
					</template>
					<template #cell-booking="{ row }">
						<s-badge v-if="deviceBooking(row)" :label="deviceBooking(row).label" tone="white" bg-opacity="10" class="devices-section__booking" />
						<span v-else class="text-secondary">—</span>
					</template>
					<template #cell-client="{ row }">
						<span :title="row.client" :class="row.client ? 'font-weight-semibold' : 'text-secondary'">{{ row.client || "—" }}</span>
					</template>
					<template #cell-tariff="{ row }">
						<span class="text-content-secondary" :title="row.tariff">{{ row.tariff || "—" }}</span>
					</template>
					<template #cell-app="{ row }">
						<span class="text-content-secondary" :title="row.app">{{ row.app || "—" }}</span>
					</template>
					<template #cell-actions="{ row }">
						<v-btn
							:aria-expanded="contextMenu.show && menuDevice?.id === row.id"
							icon="dots"
							variant="text"
							color="secondary"
							size="28"
							class="devices-section__actions"
							:aria-label="t('devices.actions')"
							@click.stop="openRowMenu(section.id, { event: $event, row })"
						/>
					</template>
					<template #cell-booking-hover-popup="{ row }">
						<div v-if="deviceBooking(row)?.time" class="upcoming-bookings bg-menu px-2 py-1 text-white">
							<div class="d-flex align-center ga-2 text-content-secondary">
								<v-icon icon="calendar-check" size="16" />
								{{ $t('devices.upcomingBooking') }}
							</div>
							<div class="d-flex align-center ga-2 flex-wrap">
								<span class="text-secondary">{{ deviceBooking(row).date }}</span>
								<strong>{{ deviceBooking(row).time }}{{ deviceBooking(row).end ? ` → ${deviceBooking(row).end}` : "" }}</strong>
								<span v-if="deviceBooking(row).client" class="text-secondary">{{ deviceBooking(row).client }}</span>
							</div>
						</div>
					</template>
				</s-data-table>
			</div>
		</s-collapse>

		<device-control
			v-if="menuDevice && !isCollapsed(section.id) && contextMenu.bootcampId === section.id"
			v-model:visible="contextMenu.show"
			:x="contextMenu.x"
			:y="contextMenu.y"
			:menu-target="contextMenu.target"
			:row="menuDevice"
			:editing="editing"
			@show-details="emit('show-details', menuDevice)"
			:reserve="devicesStore.mode !== 'primary'"
			:move-disabled="devicesStore.mode === 'offline' || devicesStore.centralLoginRequired"
			:read-only="devicesStore.centralLoginRequired"
			@action="emit('device-action', $event)"
		/>
	</div>
</template>

<script setup>
	import { deviceOperationsI18n as i18n } from "@/plugins/deviceOperationsI18n";
	import { useDeviceCatalogStore } from "@/store/deviceCatalog";
	import { deviceBooking, deviceClientName, deviceStatus, deviceText, deviceTime, matchesDeviceFilter } from "@/utils/device";
	import { deviceGroupTitle, UNGROUPED_ID } from "@/store/devices";
	const props = defineProps({
		filter: { type: String, default: "all" },
		editing: Boolean,
	});
	const selection = defineModel("selection", { type: Array, default: () => [] });
	const emit = defineEmits(["selection-change", "show-details", "device-action", "group-power"]);

	const devicesStore = useDeviceCatalogStore();
	const { t } = i18n.global;

	const selectedRowsByBootcamp = $ref({});
	const collapsedByBootcamp = $ref({});
	let renamingId = $ref(null);

	useEventListener("keydown", (event) => {
		if (event.key !== "Escape" || !renamingId || document.querySelector(".v-menu.v-overlay--active, .v-dialog.v-overlay--active")) return;
		event.preventDefault();
		event.stopPropagation();
		renamingId = null;
	}, { capture: true });

	const contextMenu = $ref({
		show: false,
		bootcampId: null,
		x: 0,
		y: 0,
		target: null,
		row: null,
		rowIdx: null,
	});


	const menuDevice = $computed(() => devicesStore.getDeviceById(contextMenu.row?.id));
	const loading = $computed(() => devicesStore.loading);
	const sections = $computed(() =>
		devicesStore.bootcamps
			.map((bootcamp) => ({
				...bootcamp,
				title: bootcamp.id === UNGROUPED_ID ? t("devices.ungrouped") : deviceGroupTitle(bootcamp),
				rows: bootcamp.devices
					.map((device, index) => ({ device, number: index + 1 }))
					.filter(({ device }) => matchesDeviceFilter(device, props.filter))
					.map(({ device, number }) => ({
						...device,
						number,
						name: deviceText(device.name) || t("devices.unnamed"),
						status: deviceStatus(device),
						client: deviceClientName(device),
						tariff: deviceText(device.tariff ?? device.session?.tariff),
						start: deviceTime(device.start ?? device.session?.createdAt),
						end: deviceTime(device.end ?? device.session?.endAt),
						app: deviceText(device.app),
					})),
			}))
			.filter((section) => section.rows.length || (props.filter === "all" && section.id !== UNGROUPED_ID))
	);

	const columns = $computed(() => [
		{ key: "number", label: "№", width: 40, align: "start", sortable: false },
		{ key: "name", label: t("devices.name"), strong: true, align: "start", sortable: false },
		{ key: "status", label: t("devices.status"), width: 120, align: "start" },
		{ key: "booking", label: t("devices.reservation"), width: 144, align: "start", sortable: false },
		{ key: "client", label: t("common.searchClient"), align: "start", sortable: false },
		{ key: "tariff", label: t("devices.tariff"), align: "start", sortable: false },
		{ key: "start", label: t("devices.start"), width: 104, align: "end" },
		{ key: "end", label: t("devices.end"), width: 96, align: "end", sortable: false },
		{ key: "app", label: t("devices.app"), align: "start", sortable: false },
		{ key: "actions", label: "", width: 48, align: "end", sortable: false },
	]);

	const onSelectionChange = (bootcampId, rows) => {
		selectedRowsByBootcamp[bootcampId] = rows;
		const selectedRows = Object.values(selectedRowsByBootcamp).flat().filter((row) => devicesStore.getDeviceById(row.id));
		const previousIds = new Set(selection.value.map(row => row.id));
		selection.value = selectedRows;
		if (selectedRows.length !== previousIds.size || selectedRows.some(row => !previousIds.has(row.id))) {
			emit("selection-change", selectedRows);
		}
	};

	function clearSelection() {
		for (const groupId of Object.keys(selectedRowsByBootcamp)) selectedRowsByBootcamp[groupId] = [];
		selection.value = [];
	}
	defineExpose({ clearSelection });

	const isCollapsed = (bootcampId) => Boolean(collapsedByBootcamp[bootcampId]);

	const toggleCollapsed = (bootcampId) => {
		collapsedByBootcamp[bootcampId] = !isCollapsed(bootcampId);
	};

	const openRowMenu = (bootcampId, { event, row, rowIdx }) => {
		event?.preventDefault?.();
		contextMenu.show = true;
		contextMenu.bootcampId = bootcampId;
		contextMenu.x = event?.clientX || 0;
		contextMenu.y = event?.clientY || 0;
		contextMenu.target = event?.target || event?.currentTarget || null;
		contextMenu.row = row;
		contextMenu.rowIdx = rowIdx;
	};
</script>

<style scoped lang="scss">
	.devices-section {
		border-radius: 12px;
		min-width: 0;
		&__name {
			font-size: 14px;
			line-height: 20px;
		}
		&__actions {
			:deep(.v-icon) { font-size: 16px; }

			&[aria-expanded="true"] { background: rgba(var(--v-theme-white), 0.102); }
		}

		:deep(.s-data-table tbody tr.s-data-table__row--selected td) {
			background: rgba(var(--v-theme-group-01), 0.1216);
		}

		:deep(.s-data-table :is(th, td):first-child) {
			border-start-start-radius: 12px;
			border-end-start-radius: 12px;
		}

		:deep(.s-data-table :is(th, td):last-child) {
			border-start-end-radius: 12px;
			border-end-end-radius: 12px;
		}

		:deep(.s-data-table__selection-cell .bg-group-01 .v-icon) {
			color: rgb(var(--v-theme-device-ink));
		}

		&__booking { font-weight: 600; }
		:deep(.s-data-table th) {
			height: 40px;
			font-size: 12px;
			color: rgb(var(--v-theme-caption)) !important;
		}
		:deep(.s-data-table th > .opacity-60) { opacity: 1 !important; }

		:deep(.s-data-table th.text-end),
		:deep(.s-data-table td.text-end) { padding-inline-end: 12px !important; }
		&__status {
			font-size: 12px !important;
			color: rgb(var(--v-theme-content-secondary)) !important;

			:deep(.v-icon) { color: var(--device-status-color); }
		}
		:deep(.s-data-table table) {
			min-width: 1000px;
		}
		:deep(.s-data-table .v-table__wrapper) {
			overflow-x: auto;
		}
	}
	.upcoming-bookings {
		font-size: 12px;
		border-radius: 10px;
		backdrop-filter: blur(8px);
	}
</style>

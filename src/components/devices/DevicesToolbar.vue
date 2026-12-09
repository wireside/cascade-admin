<template>
	<div class="devices-toolbar d-flex flex-column ga-4">
		<div class="d-flex align-center ga-3 flex-wrap">
			<h1 class="devices-toolbar__title ma-0">{{ $t('navigation.devices') }}</h1>
			<v-btn v-if="!editing" color="device-button" class="text-white" prepend-icon="pencil" height="36" @click="editing = true">{{ $t('devices.edit') }}</v-btn>
			<template v-else>
				<v-spacer />
				<v-btn color="device-button" class="text-white" prepend-icon="folder" height="36" :disabled="centralOnlyDisabled || !devicesStore.locationId" @click="emit('create-group')">{{ $t('devices.createGroup') }}</v-btn>
				<v-btn color="device-button" class="text-white" prepend-icon="plus" height="36" :disabled="centralOnlyDisabled || !devicesStore.unregisteredClients.length" @click="emit('create-device')">{{ $t('devices.addDevice') }}</v-btn>
				<v-btn prepend-icon="check" color="primary" class="text-on-primary" height="36" @click="editing = false">{{ $t('devices.done') }}</v-btn>
			</template>
		</div>
		<div class="d-flex align-center justify-space-between ga-2 flex-wrap">
			<div class="devices-toolbar__filters d-flex flex-wrap" role="group" :aria-label="$t('devices.filter')">
				<v-btn
					v-for="item in filters"
					:key="item.value"
					:aria-pressed="filter === item.value"
					:class="filter === item.value ? 'devices-toolbar__filter--selected text-white' : 'text-content-secondary'"
					class="devices-toolbar__filter"
					color="device-button"
					height="28"
					@click="filter = item.value"
				>
					<v-icon :icon="item.icon || 'status-dot'" :color="item.tone" :size="item.icon ? 16 : 8" />
					{{ $t(item.label) }}
					<span class="text-secondary">{{ item.count }}</span>
				</v-btn>
			</div>
			<div v-if="selection.length" class="d-flex align-center ga-2 flex-wrap">
				<v-menu>
					<template #activator="{ props }">
						<v-btn v-bind="props" prepend-icon="move" append-icon="down" height="28" :disabled="moveDisabled || selection.length !== 1">{{ $t('devices.move') }}</v-btn>
					</template>
					<v-list density="compact">
						<v-list-item :title="$t('devices.ungrouped')" @click="emit('move', UNGROUPED_ID)" />
						<v-list-item v-for="group in groups" :key="group.id" :title="deviceGroupTitle(group)" @click="emit('move', group.id)" />
					</v-list>
				</v-menu>
				<v-menu>
					<template #activator="{ props }">
						<v-btn v-bind="props" prepend-icon="power" append-icon="down" height="28" :disabled="centralOnlyDisabled">{{ $t('power.title') }}</v-btn>
					</template>
					<v-list density="compact">
						<device-power-items @action="emit('power', $event)" />
					</v-list>
				</v-menu>
				<v-btn height="28" color="primary" variant="tonal" :title="$t('devices.clearSelection')" @click="emit('clear-selection')">{{ $t('devices.selected', { count: selection.length }) }}</v-btn>
			</div>
		</div>
	</div>
</template>

<script setup>
	import DevicePowerItems from "@/components/devices/DevicePowerItems.vue";
	import { useDeviceCatalogStore } from "@/store/deviceCatalog";
	import { matchesDeviceFilter } from "@/utils/device";
	import { deviceGroupTitle, UNGROUPED_ID } from "@/store/devices";

	defineProps({ selection: { type: Array, default: () => [] } });
	const emit = defineEmits(["create-group", "create-device", "move", "clear-selection", "power"]);
	const filter = defineModel("filter", { type: String, default: "all" });
	const editing = defineModel("editing", { type: Boolean, default: false });
	const devicesStore = useDeviceCatalogStore();
	const centralOnlyDisabled = $computed(() => devicesStore.mode !== "primary" || devicesStore.loading || devicesStore.saving);
	const moveDisabled = $computed(() => !devicesStore.mode || devicesStore.mode === "offline" || devicesStore.centralLoginRequired ||
		devicesStore.loading || devicesStore.saving);
	const groups = $computed(() => devicesStore.bootcamps.filter((group) => group.id !== UNGROUPED_ID));
	const filterOptions = [
		{ value: "all", label: "devices.all", icon: "mdi:mdi-monitor" },
		{ value: "powered", label: "dashboard.poweredOn", tone: "success" },
		{ value: "session", label: "dashboard.activeSessions", tone: "device-info" },
		{ value: "service", label: "devices.maintenance", tone: "warning" },
		{ value: "admin", label: "dashboard.elevatedAccess", tone: "red" },
		{ value: "shell", label: "dashboard.noShell", tone: "muted" },
	];
	const filters = $computed(() =>
		filterOptions.map((item) => ({
			...item,
			count: devicesStore.devices.filter((device) => matchesDeviceFilter(device, item.value)).length,
		}))
	);
</script>

<style scoped lang="scss">
	.devices-toolbar {
		&__title { font-size: 20px; line-height: 28px; }

		&__filters { gap: 6px; }

		&__filter {
			min-width: 0;
			padding-inline: 10px;
			font-size: 12px;

			&--selected { background: rgba(var(--v-theme-primary), 0.1216) !important; }

			:deep(.v-btn__content) { gap: 6px; }
		}
	}
</style>

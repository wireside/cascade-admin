<template>
	<component :is="inline ? 'aside' : VDialog" v-bind="dialogProps" @update:model-value="modalOpen = $event" @click:outside="emit('click-outside', $event)">
		<v-sheet
			:width="inline ? undefined : 352"
			:height="inline ? undefined : 566"
			rounded="lg"
			elevation="0"
			class="devices-details-panel bg-device-group-surface text-white px-5 pb-2 pt-4 overflow-y-auto"
		>
			<div
				v-if="loading"
				class="d-flex align-center justify-center fill-height"
			>
				<v-progress-circular
					indeterminate
					color="primary"
					size="48"
					width="4"
				/>
			</div>

			<template v-else>
				<div class="d-flex align-center ga-2 pb-3">
					<div class="devices-details-panel__title font-weight-medium text-truncate" :title="deviceDetails.name">
						{{ deviceDetails.name }}
					</div>

					<div class="d-flex align-center ga-2 flex-shrink-0">
						<s-status
							:label="deviceDetails.status.label"
							:tone="deviceDetails.status.tone"
							class="devices-details-panel__status"
							pill
						/>

						<v-btn
							icon
							:density="null"
							variant="text"
							color="white"
							width="28"
							height="28"
							rounded="sm"
							:aria-label="t('devices.closeDetails')"
							class="bg-opacity-10 text-white"
							@click="modalOpen = false"
						>
							<v-icon
								icon="close"
								size="16"
								class="opacity-70"
							/>
						</v-btn>
					</div>
				</div>

				<div class="devices-details-panel__content d-flex flex-column">
					<div
						v-for="item in specItems"
						:key="item.label"
						class="py-2"
					>
						<div class="devices-details-panel__label d-flex align-center ga-1 mb-1">
							<v-icon :icon="item.icon" size="14" />{{ item.label }}
						</div>
						<div class="devices-details-panel__value font-weight-medium text-white">{{ item.value }}</div>
					</div>

					<div class="devices-details-panel__disks d-flex flex-column py-2">
						<div class="devices-details-panel__label"><v-icon icon="mdi:mdi-harddisk" size="14" /> {{ t("devices.disks") }}</div>

						<div
							v-for="(disk, index) in deviceDetails.disks"
							:key="index"
							class="devices-details-panel__disk"
						>
							<div class="d-flex justify-space-between ga-2 text-secondary text-caption">
								<span>{{ disk.name }} {{ disk.caption }}</span>
								<span v-if="disk.usedPercent !== null" class="text-no-wrap">{{ t("devices.diskUsage", { percent: disk.usedPercent }) }}</span>
							</div>
							<v-progress-linear v-if="disk.usedPercent !== null" :model-value="disk.usedPercent" :color="disk.tone" height="8" rounded rounded-bar />

						</div>
						<span v-if="!deviceDetails.disks.length" class="text-secondary">—</span>
					</div>

					<div class="py-2">
						<div class="devices-details-panel__label mb-1"><v-icon icon="sidebar" size="14" /> {{ t("devices.activeApp") }}</div>
						<div class="devices-details-panel__value font-weight-medium">{{ deviceDetails.app }}</div>
					</div>

					<div class="py-2">
						<div class="devices-details-panel__label mb-1"><v-icon icon="mdi:mdi-lan" size="14" /> {{ t("devices.network") }}</div>
						<div class="devices-details-panel__value font-weight-medium">{{ deviceDetails.network.ip }}</div>
						<div v-if="deviceDetails.network.mac" class="devices-details-panel__mac text-content-secondary font-weight-semibold">
							{{ deviceDetails.network.mac }}
						</div>
					</div>
				</div>
				<div v-if="inline" class="d-flex flex-column ga-2 pt-2 pb-3">
					<v-btn :disabled="!allowPower || !powered" prepend-icon="arrow-clockwise" color="device-button" class="text-white" height="36" @click="emit('action', 'reboot')">{{ $t('power.restart') }}</v-btn>
					<v-btn :disabled="!allowPower || powerState === 'unknown'" :prepend-icon="powered ? 'power' : 'lightning'" :color="powered ? 'red' : 'primary'" variant="tonal" height="36" @click="emit('action', powered ? 'power-off' : 'power-on')">{{ t(powered ? "power.shutdown" : "power.wake") }}</v-btn>
				</div>
			</template>
		</v-sheet>
	</component>
</template>

<script setup>
	import { useI18n } from "vue-i18n";
	const { t } = useI18n();
	import { VDialog } from "vuetify/components";
	import { deviceDisks, deviceMemoryModules, devicePowerState, deviceStatus, deviceText } from "@/utils/device";
	const modalOpen = defineModel("modalOpen", {
		type: Boolean,
		default: false,
	});
	const emit = defineEmits(["click-outside", "action"]);

	const props = defineProps({
		inline: Boolean,
		allowPower: { type: Boolean, default: true },
		device: {
			type: Object,
			default: null,
		},
		loading: {
			type: Boolean,
			default: false,
		},
	});

	const dialogProps = $computed(() => props.inline ? {} : {
		modelValue: modalOpen.value,
		scrim: false,
		retainFocus: false,
		persistent: true,
		noClickAnimation: true,
		class: "devices-details-dialog",
		width: 352,
		height: 566,
		scrollStrategy: "none",
		transition: "fade-transition",
		onKeydown: (event) => {
			if (event.key === "Escape") modalOpen.value = false;
		},
	});
	const powerState = $computed(() => devicePowerState(props.device));
	const powered = $computed(() => powerState === "on");

	const deviceDetails = $computed(() => ({
		name: deviceText(props.device?.name) || t("devices.unnamed"),
		status: deviceStatus(props.device),
		processor: deviceText(props.device?.processor) || "—",
		memory: deviceMemoryModules(props.device?.rams) || deviceText(props.device?.memory) || "—",
		gpu: deviceMemoryModules(props.device?.gpus) || deviceText(props.device?.gpu) || "—",
		disks: deviceDisks(props.device?.disks),
		app: deviceText(props.device?.app) || "—",
		network: {
			ip: deviceText(props.device?.network?.ip) || "—",
			mac: deviceText(props.device?.network?.mac),
		},
	}));

	const specItems = $computed(() => [
		{
			label: t("devices.processor"),
			icon: "mdi:mdi-cpu-64-bit",
			value: deviceDetails.processor,
		},
		{
			label: t("devices.ram"),
			icon: "mdi:mdi-memory",
			value: deviceDetails.memory,
		},
		{
			label: t("devices.gpu"),
			icon: "mdi:mdi-monitor",
			value: deviceDetails.gpu,
		},
	]);
</script>

<style scoped lang="scss">
	:global(.devices-details-dialog .v-overlay__content) {
		position: fixed !important;
		inset-block-start: 165px !important;
		inset-inline-end: 37px !important;
		inset-block-end: auto !important;
		inset-inline-start: auto !important;
		margin: 0 !important;
		width: 352px !important;
		max-width: calc(100vw - 40px) !important;
		max-height: calc(100dvh - 185px) !important;
	}

	.devices-details-panel {
		border-radius: 12px !important;


		&__title {
			font-size: 16px;
			font-weight: 600;
			line-height: 24px;
		}

		&__content {
			font-size: 14px;
		}

		&__label {
			color: rgb(var(--v-theme-caption));
			line-height: 16px;
			font-size: 12px;
			font-weight: 600;
		}

		&__value {
			overflow-wrap: anywhere;
			font-size: 14px;
			line-height: 20px;
			font-weight: 600 !important;
		}

		&__disks {
			gap: 10px;
		}
		&__disk { display: grid; gap: 4px; }
		&__mac {
			font-size: 14px;
			line-height: 20px;
			margin-top: 4px;
		}
	}
</style>

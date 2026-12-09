<template>
	<div
		v-if="visible"
		class="control-menu"
	>
		<div
			class="control-menu__backdrop"
			@click="closeMenu"
			@wheel.prevent
			@touchmove.prevent
		/>

		<div
			ref="fallbackTarget"
			:style="fallbackTargetStyle"
		/>

		<v-menu
			v-model="menuOpen"
			:offset="[-8, -12]"
			:target="resolvedTarget"
			:close-on-content-click="false"
			close-on-back
			transition="fade-transition"
			location="bottom start"
			scroll-strategy="reposition"
		>
			<v-list
				class="control-menu__content"
				@wheel.prevent
				@touchmove.prevent
			>
				<v-list-item
					prepend-icon="identification-card"
					:title="t('devices.details')"
					height="32"
					@click="showDetails"
				/>
				<v-divider class="my-1" />
				<v-list-subheader class="control-menu__label">{{ $t('common.searchClient') }}</v-list-subheader>
				<v-list-item :title="$t('devices.chooseTariff')" prepend-icon="tag" disabled @click="onAction('tariff')" />
				<v-list-item :title="$t('devices.topUp')" prepend-icon="wallet" disabled @click="onDepositUp" />
				<v-menu location="start top" :offset="4" open-on-hover>
					<template #activator="{ props }">
						<v-list-item v-bind="props" :title="$t('devices.booking')" prepend-icon="calendar" append-icon="right" />
					</template>
					<v-list class="control-menu__content control-menu__content--nested">
						<v-list-item :title="t(deviceBooking(row) ? 'devices.editBooking' : 'devices.addBooking')" prepend-icon="calendar" @click="onAction('booking')" />
						<v-list-item v-if="deviceBooking(row)" :title="$t('devices.cancelBooking')" prepend-icon="close" @click="onAction('cancel-booking')" />
					</v-list>
				</v-menu>
				<v-list-item :title="$t('devices.notification')" prepend-icon="bell" disabled @click="onNotification" />
				<v-list-item :title="$t('devices.transferSession')" prepend-icon="arrows-down-up" disabled @click="onAction('transfer-session')" />
				<v-list-item :title="t('deviceSessions.title')" prepend-icon="play" @click="onAction('session')" />
				<v-list-item :title="$t('devices.endSession')" prepend-icon="stop" class="text-red" :disabled="!row.session || row.sessionCompleted" @click="onAction('end-session')" />
				<v-divider class="my-1" />
				<v-list-subheader class="control-menu__label">{{ $t('devices.device') }}</v-list-subheader>
				<v-menu location="start top" :offset="4" open-on-hover>
					<template #activator="{ props }">
						<v-list-item v-bind="props" :title="t('power.title')" prepend-icon="lightning" append-icon="right" :disabled="reserve" />
					</template>
					<v-list class="control-menu__content control-menu__content--nested">
						<device-power-items single @action="onAction" />
					</v-list>
				</v-menu>
				<v-menu location="start top" :offset="4" open-on-hover>
					<template #activator="{ props }">
						<v-list-item v-bind="props" :title="$t('devices.management')" prepend-icon="gear" append-icon="right" />
					</template>
					<v-list class="control-menu__content control-menu__content--nested">
						<v-list-item :title="t(row.shellRunning === false ? 'devices.enableShell' : 'devices.disableShell')" prepend-icon="sidebar" disabled />
						<v-list-item :title="t(row.highAccess ? 'devices.disableAccess' : 'devices.enableAccess')" prepend-icon="gear" disabled />
						<v-list-item :title="$t('devices.moveDevice')" prepend-icon="move" :disabled="moveDisabled" @click="onAction('move')" />
						<v-list-item :title="$t('devices.rename')" prepend-icon="pencil" :disabled="readOnly" @click="onAction('rename')" />
						<v-list-item v-if="editing" :title="$t('devices.remove')" prepend-icon="trash" class="text-red" :disabled="reserve" @click="onAction('remove-device')" />
					</v-list>
				</v-menu>
			</v-list>
		</v-menu>
	</div>

	<deposit-modal
		v-if="depositModalOpen"
		v-model:modal-open="depositModalOpen"
		:client-name="deviceClientName(row)"
		:username="deviceClientName(row)"
		:start-date="row.start"
		:end-date="row.end"
	/>

	<notification-modal
		v-if="notificationModalOpen"
		v-model:modal-open="notificationModalOpen"
	/>
</template>

<script setup>
	import { useI18n } from "vue-i18n";
	import DevicePowerItems from "@/components/devices/DevicePowerItems.vue";
	import { deviceBooking, deviceClientName } from "@/utils/device";
	const { t } = useI18n();
	const props = defineProps({
		reserve: Boolean,
		moveDisabled: Boolean,
		readOnly: Boolean,
		editing: Boolean,
		visible: {
			type: Boolean,
			default: false,
		},
		menuTarget: {
			type: [Object, String, Function],
			default: null,
		},
		x: {
			type: Number,
			default: 0,
		},
		y: {
			type: Number,
			default: 0,
		},
		row: {
			type: Object,
			default: null,
		},
	});

	const emit = defineEmits(["update:visible", "show-details", "action"]);

	const fallbackTarget = $ref(null);

	let depositModalOpen = $ref(null);
	let notificationModalOpen = $ref(null);

	let menuOpen = $computed({
		get() {
			return props.visible;
		},
		set(value) {
			emit("update:visible", value);
		},
	});

	const fallbackTargetStyle = $computed(() => ({
		position: "fixed",
		left: `${props.x}px`,
		top: `${props.y}px`,
		width: "1px",
		height: "1px",
		opacity: 0,
		pointerEvents: "none",
	}));

	const resolvedTarget = $computed(() => props.menuTarget || fallbackTarget);

	const action = (f) => {
		return function (...args) {
			closeMenu();
			f(...args);
		};
	};

	const onDepositUp = action(() => {
		depositModalOpen = true;
	});

	const onNotification = action(() => {
		notificationModalOpen = true;
	});

	const closeMenu = () => {
		menuOpen = false;
	};
	const showDetails = () => {
		closeMenu();
		emit("show-details", props.row);
	};
	const onAction = (action) => {
		closeMenu();
		emit("action", { action, row: props.row });
	};
</script>

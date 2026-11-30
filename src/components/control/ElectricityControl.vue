<template>
	<v-menu
		v-model="menuOpen"
		open-on-hover
		:close-on-content-click="false"
		:open-delay="80"
		:close-delay="120"
		location="start top"
		:offset="[2, 0]"
		transition="fade-transition"
		scroll-strategy="reposition"
	>
		<template #activator="{ props: activatorProps }">
			<v-sheet
				v-bind="activatorProps"
				:class="{ 'bg-white bg-opacity-8': menuOpen }"
				class="px-2 py-0 d-flex align-center text-white bg-transparent"
				height="32"
			>
				<div class="d-flex w-100 align-center justify-space-between">
					<div class="d-flex ga-2 align-center">
						<v-icon
							icon="lightning"
							size="16"
						/>
						<span>Электропитание</span>
					</div>

					<div>
						<v-icon
							icon="right"
							size="14"
							class="opacity-50"
						/>
					</div>
				</div>
			</v-sheet>
		</template>

		<v-list
			class="control-menu__content control-menu__content--nested"
			@wheel.prevent
			@touchmove.prevent
		>
			<template v-for="action in actionItems" :key="action.key">
				<v-divider v-if="action.key === 'power-off'" class="my-1" />
				<v-list-item
					:title="action.label"
					:prepend-icon="action.icon"
					:class="action.className"
					:disabled="action.disabled"
					@click="onAction(action.key)"
				/>
			</template>
		</v-list>
	</v-menu>
</template>

<script setup>
	import { devicePowerState } from "@/utils/device";
	const props = defineProps({
		row: {
			type: Object,
			default: null,
		},
	});

	const emit = defineEmits(["action"]);

	let menuOpen = $ref(false);
	const power = $computed(() => devicePowerState(props.row));
	const isPoweredOn = $computed(() => power === "on");

	const actionItems = $computed(() => [
		{
			key: "power-on",
			label: "Включить",
			icon: "lightning",
			className: "text-white",
			disabled: power !== "off",
		},
		{
			key: "reboot",
			label: "Перезагрузить",
			disabled: !isPoweredOn,
			icon: "arrow-clockwise",
			className: "text-white",
		},
		{
			key: "logout",
			label: "Выйти из системы",
			disabled: !isPoweredOn,
			icon: "sign-out",
			className: "text-white",
		},
		{
			key: "power-off",
			label: "Выключить",
			icon: "stop",
			className: "text-red",
			disabled: !isPoweredOn,
		},
	]);

	const onAction = (action) => {
		menuOpen = false;
		emit("action", {
			action,
			row: props.row,
			isPoweredOn,
		});
	};
</script>

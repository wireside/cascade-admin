<template>
	<div
		ref="gridViewport"
		class="club-layout-grid-scroll overflow-auto"
	>
		<div
			:style="gridStageStyle"
			class="club-layout-grid-stage position-relative"
		>
			<div
				ref="gridElement"
				:style="gridStyle"
				:class="{ 'club-layout-grid--editing': editing }"
				class="club-layout-grid position-absolute top-0 left-0"
				@mouseleave="emit('cell-hover', null)"
			>
				<button
					v-for="cell in cells"
					:key="cell.key"
					type="button"
					:tabindex="editing ? 0 : -1"
					:aria-disabled="!editing"
					:aria-label="$t('clubMap.cell', { x: cell.x + 1, y: cell.y + 1 })"
					:style="cellStyle(cell)"
					:class="cellClasses(cell)"
					:data-club-layout-cell="cell.key"
					:data-cell-x="cell.x"
					:data-cell-y="cell.y"
					class="club-layout-grid__cell pa-0 bg-transparent"
					@mouseenter="emit('cell-hover', cell)"
					@focus="emit('cell-hover', cell)"
					@click="emit('cell-click', cell)"
				/>

				<button
					v-for="element in renderedElements"
					:key="element.id"
					type="button"
					:style="elementStyle(element)"
					:disabled="isPreviewElement(element) || (!editing && !isDeviceElement(element))"
					:class="elementClasses(element)"
					:title="elementTitle(element)"
					:aria-pressed="editing ? selectedElementIds.includes(element.id) : undefined"
					:aria-grabbed="editing ? element.id === movingElementId : undefined"
					:data-club-layout-cell="`${element.x}:${element.y}`"
					:data-cell-x="element.x"
					:data-cell-y="element.y"
					class="club-layout-grid__element pa-0 overflow-hidden border-0 bg-transparent text-white"
					@pointerdown="onElementPointerDown(element, $event)"
					@click.stop="onElementClick(element, $event)"
				>
					<club-layout-wall
						v-if="element.type === GRID_ELEMENT_TYPE.WALL"
						:kind="element.kind"
						:rotation="element.rotation"
					/>

					<div
						v-else-if="isDeviceElement(element)"
						:style="deviceContainerStyle(element)"
						:class="{ 'club-layout-grid__device--booked': !editing && deviceBookingTime(element) }"
						class="club-layout-grid__device fill-height d-flex flex-column align-center justify-center position-relative"
					>
						<span
							class="club-layout-grid__device-id position-absolute top-0 left-0 font-weight-medium"
						>
							{{ devicePresentation(element).name }}
						</span>
						<v-icon
							v-if="editing"
							:color="devicePresentation(element).tone"
							:icon="element.type === GRID_ELEMENT_TYPE.CONSOLE ? 'game-controller' : 'sidebar'"
							size="21"
						/>
						<div
							v-if="!editing && deviceHasBooking(element) && !deviceBookingTime(element)"
							class="club-layout-grid__device-booking-icon position-absolute top-0 right-0 d-flex rounded-circle pa-1"
						>
							<v-icon
								icon="calendar-check"
								size="13"
							/>
						</div>
						<div
							v-if="!editing && deviceBookingTime(element)"
							class="club-layout-grid__device-booking position-absolute bottom-0 left-0 d-flex align-center ga-1 font-weight-medium"
						>
							<v-icon
								icon="clock"
								size="14"
							/>
							<span>{{ deviceBookingTime(element) }}</span>
						</div>
					</div>

					<div
						v-else-if="element.type === GRID_ELEMENT_TYPE.TEXT"
						class="club-layout-grid__text fill-height position-relative font-weight-medium"
					>
						<span
							:style="textAnchorStyle(element)"
							class="club-layout-grid__text-anchor position-absolute w-0 h-0"
						>
							<span
								:style="textStyle(element)"
								class="club-layout-grid__text-value position-absolute d-block text-no-wrap"
							>
								{{ element.text }}
							</span>
						</span>
					</div>

					<span
						v-else-if="element.type === GRID_ELEMENT_TYPE.TOILET"
						class="club-layout-grid__toilet text-red font-weight-medium"
					>
						WC
					</span>

					<v-icon
						v-else
						:icon="elementIcon(element.type)"
						size="20"
						class="opacity-60"
					/>
				</button>
			</div>
		</div>
	</div>
</template>

<script setup>
	import { useI18n } from "vue-i18n";
	import { GRID_ELEMENT_TYPE, TEXT_ALIGNMENT, TEXT_DIRECTION } from "@/store/clubLayout.js";
	import { deviceBooking } from "@/utils/device";
	import { UNGROUPED_COLOR } from "@/store/devices.js";

	const { t } = useI18n();
	const props = defineProps({
		gridSize: {
			type: Object,
			required: true,
		},
		elements: {
			type: Array,
			default: () => [],
		},
		devicePresentations: {
			type: Object,
			default: () => ({}),
		},
		editing: {
			type: Boolean,
			default: false,
		},
		interactionActive: {
			type: Boolean,
			default: false,
		},
		previewElement: {
			type: Object,
			default: null,
		},
		previewCells: {
			type: Array,
			default: () => [],
		},
		previewValid: {
			type: Boolean,
			default: false,
		},
		selectedElementIds: {
			type: Array,
			default: () => [],
		},
		movingElementId: {
			type: String,
			default: null,
		},
		zoom: {
			type: Number,
			default: 100,
		},
	});

	const emit = defineEmits([
		"cell-hover",
		"cell-click",
		"element-click",
		"element-drag-start",
		"element-drop",
		"element-drag-cancel",
		"device-click",
	]);
	const DRAG_THRESHOLD = 5;
	const CELL_SIZE = 72;
	const GRID_GAP = 10;

	const gridViewport = ref(null);
	const { width: gridViewportWidth } = useElementSize(gridViewport, { width: 0, height: 0 }, { box: "border-box" });

	let gridElement = $ref(null);
	let pointerDrag = null;
	let suppressClick = false;

	const cells = $computed(() =>
		Array.from({ length: props.gridSize.width * props.gridSize.height }, (_, index) => {
			const x = index % props.gridSize.width;
			const y = Math.floor(index / props.gridSize.width);
			return { x, y, key: `${x}:${y}` };
		})
	);

	const previewCellKeys = $computed(() => new Set(props.previewCells.map(({ x, y }) => `${x}:${y}`)));
	const renderedElements = $computed(() =>
		props.previewElement ? [...props.elements, props.previewElement] : props.elements
	);
	const naturalGridWidth = $computed(
		() => props.gridSize.width * CELL_SIZE + Math.max(0, props.gridSize.width - 1) * GRID_GAP
	);
	const naturalGridHeight = $computed(
		() => props.gridSize.height * CELL_SIZE + Math.max(0, props.gridSize.height - 1) * GRID_GAP
	);
	const fitScale = $computed(() => (gridViewportWidth.value > 0 ? gridViewportWidth.value / naturalGridWidth : 1));
	const zoomScale = $computed(() => fitScale * Math.min(1.5, Math.max(0.5, props.zoom / 100)));
	const gridStageStyle = $computed(() => ({
		width: `${naturalGridWidth * zoomScale}px`,
		height: `${naturalGridHeight * zoomScale}px`,
	}));
	const gridStyle = $computed(() => ({
		gridTemplateColumns: `repeat(${props.gridSize.width}, ${CELL_SIZE}px)`,
		gridTemplateRows: `repeat(${props.gridSize.height}, ${CELL_SIZE}px)`,
		transform: `scale(${zoomScale})`,
	}));

	const cellClasses = (cell) => ({
		"club-layout-grid__cell--editing": props.editing,
		"pointer-events-none": !props.editing,
		"club-layout-grid__cell--interactive": props.interactionActive,
		"club-layout-grid__cell--preview-valid": previewCellKeys.has(cell.key) && props.previewValid,
		"club-layout-grid__cell--preview-invalid": previewCellKeys.has(cell.key) && !props.previewValid,
	});
	const cellStyle = (cell) => ({
		gridColumnStart: cell.x + 1,
		gridRowStart: cell.y + 1,
	});

	const elementStyle = (element) => ({
		gridColumnStart: element.x + 1,
		gridRowStart: element.y + 1,
	});

	const elementClasses = (element) => {
		const isDevice = isDeviceElement(element);
		const isWall = element.type === GRID_ELEMENT_TYPE.WALL;
		const isText = element.type === GRID_ELEMENT_TYPE.TEXT;
		const isMoving = element.id === props.movingElementId;
		const isPreview = isPreviewElement(element);
		const isInteractive = props.editing || isDevice;

		return {
			"overflow-visible": isWall || isText,
			"cursor-pointer": isInteractive && !props.editing,
			"cursor-grab": isInteractive && props.editing && !isMoving,
			"cursor-grabbing opacity-40 border-dashed": isMoving,
			"pointer-events-none opacity-60 border-dashed": isPreview,
			"club-layout-grid__element--selected": props.selectedElementIds.includes(element.id),
			"club-layout-grid__element--moving": isMoving,
			"club-layout-grid__element--interactive": isInteractive,
			"club-layout-grid__element--preview": isPreview,
			"club-layout-grid__element--preview-invalid": isPreview && !props.previewValid,
		};
	};

	const isPreviewElement = (element) => element === props.previewElement;
	const isDeviceElement = ({ type }) => type === GRID_ELEMENT_TYPE.DEVICE || type === GRID_ELEMENT_TYPE.CONSOLE;

	const devicePresentation = (element) =>
		props.devicePresentations[element.deviceId] || {
			name: t("clubMap.deviceFallback", { id: element.deviceId }),
			tone: UNGROUPED_COLOR,
		};
	const deviceBookingTime = (element) => devicePresentation(element).nextBookingTime || "";
	const deviceHasBooking = (element) => Boolean(deviceBooking(devicePresentation(element)));
	const deviceContainerStyle = (element) => ({
		"--club-device-color": `var(--v-theme-${devicePresentation(element).tone})`,
	});

	const elementTitle = (element) => {
		if (props.editing) return t("clubMap.editHint");
		if (isDeviceElement(element)) return devicePresentation(element).name;
		return "";
	};

	const elementIcons = {
		[GRID_ELEMENT_TYPE.VR]: "virtual-reality",
		[GRID_ELEMENT_TYPE.STEERING_WHEEL]: "steering-wheel",
		[GRID_ELEMENT_TYPE.TARGET]: "target",
		[GRID_ELEMENT_TYPE.BOARD_GAME]: "dice-five",
		[GRID_ELEMENT_TYPE.ROOM_SERVICE]: "bell-simple-ringing",
		[GRID_ELEMENT_TYPE.COAT_RACK]: "coat-hanger",
		[GRID_ELEMENT_TYPE.SOFA]: "couch",
		[GRID_ELEMENT_TYPE.COFFEE]: "coffee",
		[GRID_ELEMENT_TYPE.FOOD]: "fork-knife",
	};
	const elementIcon = (type) => elementIcons[type] || "shapes";

	const textAnchorPositions = {
		[TEXT_DIRECTION.RIGHT]: {
			[TEXT_ALIGNMENT.START]: { left: 0, top: "50%" },
			[TEXT_ALIGNMENT.CENTER]: { left: "50%", top: "50%" },
			[TEXT_ALIGNMENT.END]: { left: "100%", top: "50%" },
		},
		[TEXT_DIRECTION.DOWN]: {
			[TEXT_ALIGNMENT.START]: { left: "50%", top: 0 },
			[TEXT_ALIGNMENT.CENTER]: { left: "50%", top: "50%" },
			[TEXT_ALIGNMENT.END]: { left: "50%", top: "100%" },
		},
		[TEXT_DIRECTION.LEFT]: {
			[TEXT_ALIGNMENT.START]: { left: "100%", top: "50%" },
			[TEXT_ALIGNMENT.CENTER]: { left: "50%", top: "50%" },
			[TEXT_ALIGNMENT.END]: { left: 0, top: "50%" },
		},
		[TEXT_DIRECTION.UP]: {
			[TEXT_ALIGNMENT.START]: { left: "50%", top: "100%" },
			[TEXT_ALIGNMENT.CENTER]: { left: "50%", top: "50%" },
			[TEXT_ALIGNMENT.END]: { left: "50%", top: 0 },
		},
	};
	const textTranslations = {
		[TEXT_ALIGNMENT.START]: "translate(0, -50%)",
		[TEXT_ALIGNMENT.CENTER]: "translate(-50%, -50%)",
		[TEXT_ALIGNMENT.END]: "translate(-100%, -50%)",
	};

	const textAnchorStyle = (element) => {
		const direction = element.direction ?? TEXT_DIRECTION.RIGHT;
		const alignment = element.alignment || TEXT_ALIGNMENT.CENTER;

		return {
			...textAnchorPositions[direction][alignment],
			transform: `rotate(${direction}deg)`,
		};
	};
	const textStyle = (element) => ({
		color:
			element.color === "wall"
				? "rgba(255, 255, 255, 0.40)"
				: ["white", "red", "blue", "primary", "purple"].includes(element.color)
					? `rgb(var(--v-theme-${element.color}))`
					: element.color,
		fontSize: `${element.fontSize}px`,
		transform: textTranslations[element.alignment || TEXT_ALIGNMENT.CENTER],
	});
	const findCellAtPoint = (clientX, clientY) => {
		for (const node of document.elementsFromPoint(clientX, clientY)) {
			const cellNode = node.closest?.("[data-club-layout-cell]");

			if (!cellNode || !gridElement?.contains(cellNode)) continue;

			const x = Number(cellNode.dataset.cellX);
			const y = Number(cellNode.dataset.cellY);

			if (Number.isInteger(x) && Number.isInteger(y)) return { x, y };
		}

		return null;
	};
	const stopPointerTracking = () => {
		window.removeEventListener("pointermove", onElementPointerMove);
		window.removeEventListener("pointerup", onElementPointerUp);
		window.removeEventListener("pointercancel", onElementPointerCancel);
	};

	const finishPointerDrag = (event, cancelled = false) => {
		if (!pointerDrag || pointerDrag.pointerId !== event.pointerId) return;
		stopPointerTracking();

		if (pointerDrag.active) {
			suppressClick = true;
			emit(cancelled ? "element-drag-cancel" : "element-drop", {
				element: pointerDrag.element,
				cell: cancelled ? null : findCellAtPoint(event.clientX, event.clientY) || pointerDrag.lastCell,
			});
			emit("cell-hover", null);
			requestAnimationFrame(() => {
				suppressClick = false;
			});
		}

		pointerDrag = null;
	};

	const onElementPointerDown = (element, event) => {
		if (!props.editing || isPreviewElement(element) || event.button !== 0) return;
		stopPointerTracking();

		pointerDrag = {
			element,
			pointerId: event.pointerId,
			startX: event.clientX,
			startY: event.clientY,
			active: false,
			lastCell: { x: element.x, y: element.y },
		};
		window.addEventListener("pointermove", onElementPointerMove, { passive: false });
		window.addEventListener("pointerup", onElementPointerUp);
		window.addEventListener("pointercancel", onElementPointerCancel);
	};

	const onElementPointerMove = (event) => {
		if (!pointerDrag || pointerDrag.pointerId !== event.pointerId) return;

		if (
			!pointerDrag.active &&
			Math.hypot(event.clientX - pointerDrag.startX, event.clientY - pointerDrag.startY) >= DRAG_THRESHOLD
		) {
			pointerDrag.active = true;
			emit("element-drag-start", pointerDrag.element);
		}

		if (!pointerDrag.active) return;

		event.preventDefault();
		pointerDrag.lastCell = findCellAtPoint(event.clientX, event.clientY);
		emit("cell-hover", pointerDrag.lastCell);
	};

	const onElementPointerUp = (event) => finishPointerDrag(event);
	const onElementPointerCancel = (event) => finishPointerDrag(event, true);
	onBeforeUnmount(stopPointerTracking);

	const onElementClick = (element, event) => {
		if (suppressClick) return;

		if (props.editing) {
			emit("element-click", { element, additive: event.shiftKey });
			return;
		}

		if (isDeviceElement(element)) {
			emit("device-click", element.deviceId);
		}
	};
</script>

<style scoped lang="scss">
	.club-layout-grid-scroll {
		min-height: 0;
		overscroll-behavior-x: contain;
	}

	.club-layout-grid {
		display: grid;
		gap: 10px;
		width: max-content;
		transform-origin: top left;

		&__cell {
			z-index: 1;
			appearance: none;
			border: 1px solid transparent;
			border-radius: 10px;
			outline: none;
			transition:
				background-color 120ms ease,
				box-shadow 120ms ease;
		}

		&__cell--editing {
			border-color: rgba(255, 255, 255, 0.1);
		}

		&__cell--interactive {
			z-index: 4;
			cursor: crosshair;
		}

		&__cell--interactive:hover,
		&__cell--preview-valid {
			border-color: rgb(var(--v-theme-primary));
			background: rgba(var(--v-theme-primary), 0.08) !important;
			box-shadow: inset 0 0 0 1px rgba(var(--v-theme-primary), 0.55);
		}

		&__cell--preview-invalid {
			border-color: rgb(var(--v-theme-red));
			background: rgba(var(--v-theme-red), 0.1) !important;
			box-shadow: inset 0 0 0 1px rgba(var(--v-theme-red), 0.45);
		}

		&__element {
			z-index: 2;
			border-radius: 10px;
			outline: none;
			transition:
				border-color 140ms ease,
				box-shadow 140ms ease,
				opacity 140ms ease;
		}

		&__device {
			padding: 8px 6px;
			border-radius: 10px;
		}

		&--editing &__element--interactive {
			touch-action: none;
			user-select: none;
		}

		&__element--interactive:hover,
		&__element--selected {
			border-color: rgb(var(--v-theme-blue));
			box-shadow: inset 0 0 0 1px rgba(var(--v-theme-blue), 0.65);
		}

		&__element--preview {
			z-index: 3;
			border-color: rgb(var(--v-theme-primary));
			box-shadow: inset 0 0 0 1px rgba(var(--v-theme-primary), 0.45);
		}

		&__element--preview-invalid {
			border-color: rgb(var(--v-theme-red));
			box-shadow: inset 0 0 0 1px rgba(var(--v-theme-red), 0.4);
		}

		&__text-anchor {
			transform-origin: center;
		}

		&__text-value {
			line-height: 1;
		}

		&__device {
			color: rgb(var(--club-device-color));
			background: rgba(var(--club-device-color), 0.15);

			&--booked { box-shadow: inset 0 0 0 1.5px rgb(var(--club-device-color)); }
		}

		&__device-id {
			top: 8px !important;
			left: 6px !important;
			font-size: 12px;
			line-height: 1;
		}

		&__device-booking {
			bottom: 8px !important;
			left: 6px !important;
			font-size: 12px;
			font-weight: 500;
			line-height: 1;
		}

		&__device-booking-icon {
			top: 8px !important;
			right: 6px !important;
			background: rgba(var(--club-device-color), 0.15);
		}

		&__toilet {
			font-size: 12px;
			line-height: 1;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.club-layout-grid__cell,
		.club-layout-grid__element {
			transition: none;
		}
	}
</style>

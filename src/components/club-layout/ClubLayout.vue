<template>
	<div
		class="club-layout d-flex flex-column ga-3 text-white h-100"
		@keydown.delete.prevent="editing && deleteSelectedElements()"
	>
		<v-row
			v-if="editing"
			align="center"
			no-gutters
			class="justify-space-between flex-grow-0"
		>
			<v-col
				cols="6"
				lg="1"
				class="text-caption text-no-wrap opacity-60 d-inline-flex flex-wrap"
			>
				<span>{{ $t('clubMap.selectedTool') }}</span>
				<span class="text-white">{{ toolLabel }}</span>
			</v-col>

			<v-col
				cols="12"
				lg="auto"
				order="3"
				order-lg="2"
				class="d-flex justify-center overflow-hidden px-1"
			>
				<club-layout-toolbar
					:active-tool="activeTool"
					:selected-element="selectedElement"
					:selected-count="selectedElementIds.length"
					:devices="deviceOptions"
					:placed-device-ids="placedDeviceIds"
					@select-tool="selectTool"
					@rotate-selected="rotateSelectedElement"
					@set-text-alignment="setSelectedTextAlignment"
					@delete-selected="deleteSelectedElements"
				/>
			</v-col>

			<v-col
				cols="6"
				lg="auto"
				order="2"
				order-lg="3"
				class="d-flex align-center justify-end ga-2"
			>
				<v-btn
					prepend-icon="clock-counter-clockwise"
					variant="flat"
					color="surface"
					height="44"
					rounded="md"
					class="px-5 text-secondary"
					:disabled="busy"
					@click="cancelEditing"
				>
					{{ $t('clubMap.cancel') }}
				</v-btn>
				<v-btn icon="arrow-clockwise" variant="flat" color="surface" size="44" rounded="md"
					:title="t('clubMap.reset')" :aria-label="t('clubMap.reset')" :disabled="busy || !canEdit" @click="resetMap" />
				<v-btn
					prepend-icon="floppy-disk"
					variant="tonal"
					color="primary"
					height="44"
					rounded="md"
					class="px-5"
					:disabled="busy || !canEdit" :loading="busy" @click="saveChanges"
				>
					{{ $t('clubMap.save') }}
				</v-btn>
			</v-col>
		</v-row>

		<div
			v-else
			class="d-flex align-center justify-space-between"
		>
			<v-btn
				rounded="md"
				variant="flat"
				size="40"
				:title="$t('clubMap.info')"
				class="bg-white bg-opacity-5 text-white"
			>
				<v-icon
					icon="mdi:mdi-information-slab-circle-outline"
					size="18"
					class="opacity-60"
				/>
			</v-btn>
			<v-btn
				rounded="md"
				variant="flat"
				size="40"
				:title="$t('clubMap.edit')"
				class="bg-white bg-opacity-5 text-white"
				:disabled="!canEdit"
				@click="enterEditMode"
			>
				<v-icon
					icon="pencil"
					size="18"
					class="opacity-60"
				/>
			</v-btn>
		</div>

		<div
			:class="{ 'pt-5': !editing }"
			class="club-layout__grid d-flex flex-column flex-1-1-0 position-relative"
		>
			<club-layout-grid
				class="flex-1-1-0"
				:grid-size="gridSize"
				:elements="visibleElements"
				:device-presentations="devicePresentations"
				:editing="editing"
				:interaction-active="interactionActive"
				:preview-element="previewElement"
				:preview-cells="previewCells"
				:preview-valid="previewValid"
				:selected-element-ids="selectedElementIds"
				:moving-element-id="movingElementId"
				:zoom="zoom"
				@cell-hover="hoveredCell = $event"
				@cell-click="onCellClick"
				@element-click="onElementClick"
				@element-drag-start="onElementDragStart"
				@element-drop="onElementDrop"
				@element-drag-cancel="finishElementDrag"
				@device-click="emit('device-click', $event)"
			/>
		</div>

		<club-layout-zoom
			v-model="zoom"
			class="position-fixed right-0 bottom-0 ma-6"
		/>
	</div>
</template>

<script setup>
	import { useI18n } from "vue-i18n";
	import { GRID_ELEMENT_TYPE, TEXT_DIRECTION, WALL_ROTATIONS } from "@/store/clubLayout.js";
	import { DEVICE_TYPE, UNGROUPED_COLOR } from "@/store/devices.js";

	const editing = defineModel("editing", {
		type: Boolean,
		default: false,
	});
	const props = defineProps({
		plan: { type: Object, required: true },
		groups: { type: Array, required: true },
		canEdit: Boolean,
		savePlan: { type: Function, required: true },
		resetPlan: { type: Function, required: true },
	});
	const emit = defineEmits(["device-click"]);
	const { t } = useI18n();

	let draftElements = $ref([]);
	let draftGridSize = $ref(null);
	let busy = $ref(false);
	let activeTool = $ref({ mode: "select" });
	let selectedElementIds = $ref([]);
	let movingElementId = $ref(null);
	let hoveredCell = $ref(null);
	let zoom = $ref(100);

	const cloneElements = (elements) => elements.map((element) => ({ ...element }));
	const createDraftElementId = () =>
		globalThis.crypto?.randomUUID?.() || `layout-draft-${Date.now()}-${Math.random().toString(16).slice(2)}`;

	const gridSize = $computed(() => editing.value ? draftGridSize : props.plan.gridSize);
	const visibleElements = $computed(() => editing.value ? draftElements : props.plan.elements);
	const selectedElements = $computed(() => draftElements.filter(({ id }) => selectedElementIds.includes(id)));
	const selectedElement = $computed(() => (selectedElements.length === 1 ? selectedElements[0] : null));
	const isDeviceElement = ({ type }) => type === GRID_ELEMENT_TYPE.DEVICE || type === GRID_ELEMENT_TYPE.CONSOLE;
	const placedDeviceIds = $computed(() =>
		draftElements.filter(isDeviceElement).map(({ deviceId }) => String(deviceId))
	);
	const deviceOptions = $computed(() =>
		props.groups.flatMap((bootcamp) =>
			bootcamp.devices.map((device) => ({
				...device,
				type: device.type || DEVICE_TYPE.COMPUTER,
				tone: bootcamp.color || UNGROUPED_COLOR,
			}))
		)
	);
	const devicePresentations = $computed(() =>
		Object.fromEntries(deviceOptions.map((device) => [String(device.id), device]))
	);
	const movingElement = $computed(() => draftElements.find(({ id }) => id === movingElementId));
	const buildInteractiveElement = (cell) => {
		if (!cell) return null;

		if (activeTool.mode === "place") {
			return {
				id: "placement-preview",
				...activeTool.element,
				x: cell.x,
				y: cell.y,
			};
		}

		if (movingElement) {
			return {
				...movingElement,
				id: "movement-preview",
				x: cell.x,
				y: cell.y,
			};
		}

		return null;
	};
	const previewElement = $computed(() => buildInteractiveElement(hoveredCell));
	const previewCells = $computed(() => (previewElement ? getElementCells(previewElement) : []));
	const previewValid = $computed(() => {
		if (!previewElement) return false;
		return movingElement ? canMoveDraftElement(previewElement) : canPlaceDraftElement(previewElement);
	});
	const interactionActive = $computed(() => editing.value && (activeTool.mode === "place" || Boolean(movingElement)));

	const toolLabel = $computed(() => {
		if (!editing.value) return `${gridSize.width} × ${gridSize.height}`;
		if (movingElement) return t("clubMap.moving");
		if (activeTool.mode === "select") {
			return selectedElementIds.length ? t("clubMap.selectedCount", { count: selectedElementIds.length }) : t("clubMap.selection");
		}

		return t(
			{
				[GRID_ELEMENT_TYPE.WALL]: "clubMap.elements.wall",
				[GRID_ELEMENT_TYPE.TEXT]: "clubMap.elements.text",
				[GRID_ELEMENT_TYPE.DEVICE]: "clubMap.elements.computer",
				[GRID_ELEMENT_TYPE.CONSOLE]: "clubMap.elements.console",
				[GRID_ELEMENT_TYPE.VR]: "clubMap.elements.vr",
				[GRID_ELEMENT_TYPE.STEERING_WHEEL]: "clubMap.elements.simulator",
				[GRID_ELEMENT_TYPE.TARGET]: "clubMap.elements.gameArea",
				[GRID_ELEMENT_TYPE.BOARD_GAME]: "clubMap.elements.boardGames",
				[GRID_ELEMENT_TYPE.ROOM_SERVICE]: "clubMap.elements.service",
				[GRID_ELEMENT_TYPE.TOILET]: "clubMap.elements.restroom",
				[GRID_ELEMENT_TYPE.COAT_RACK]: "clubMap.elements.coatRack",
				[GRID_ELEMENT_TYPE.SOFA]: "clubMap.elements.sofa",
				[GRID_ELEMENT_TYPE.COFFEE]: "clubMap.elements.coffee",
				[GRID_ELEMENT_TYPE.FOOD]: "clubMap.elements.kitchen",
			}[activeTool.element?.type] || "clubMap.placement"
		);
	});

	function getElementCells(element) {
		return [{ x: element.x, y: element.y }];
	}

	function canPlaceDraftElement(element) {
		const cells = getElementCells(element);
		const isInsideGrid = cells.every(
			({ x, y }) => x >= 0 && x < gridSize.width && y >= 0 && y < gridSize.height
		);

		if (!isInsideGrid) return false;

		const occupiedCells = new Set(
			draftElements.flatMap((placedElement) => getElementCells(placedElement)).map(({ x, y }) => `${x}:${y}`)
		);

		if (cells.some(({ x, y }) => occupiedCells.has(`${x}:${y}`))) return false;

		return !(
			isDeviceElement(element) &&
			draftElements.some(
				(placedElement) => isDeviceElement(placedElement) && placedElement.deviceId === element.deviceId
			)
		);
	}

	function canMoveDraftElement(element) {
		return (
			element.x >= 0 &&
			element.x < gridSize.width &&
			element.y >= 0 &&
			element.y < gridSize.height
		);
	}

	function resetEditorState(plan = props.plan) {
		draftElements = cloneElements(plan.elements);
		draftGridSize = { ...plan.gridSize };
		activeTool = { mode: "select" };
		selectedElementIds = [];
		movingElementId = null;
		hoveredCell = null;
	}

	function enterEditMode() {
		resetEditorState();
		editing.value = true;
	}

	function cancelEditing() {
		resetEditorState();
		editing.value = false;
	}

	async function resetMap() {
		if (busy || !props.canEdit) return;
		busy = true;
		try {
			const plan = await props.resetPlan({ gridSize, elements: draftElements });
			if (plan && editing.value) resetEditorState(plan);
		} finally { busy = false; }
	}

	async function saveChanges() {
		if (busy || !props.canEdit) return;
		busy = true;
		try {
			if (await props.savePlan({ gridSize: { ...gridSize }, elements: cloneElements(draftElements) })) editing.value = false;
		} finally { busy = false; }
	}

	function selectTool(tool) {
		activeTool = tool;
		hoveredCell = null;

		if (tool.mode === "place") {
			selectedElementIds = [];
		}

		movingElementId = null;
	}

	function onElementClick({ element, additive }) {
		if (activeTool.mode === "select" && additive) {
			selectedElementIds = selectedElementIds.includes(element.id)
				? selectedElementIds.filter((id) => id !== element.id)
				: [...selectedElementIds, element.id];
			return;
		}

		selectedElementIds = [element.id];
	}

	function onElementDragStart(element) {
		activeTool = { mode: "select" };
		selectedElementIds = [element.id];
		movingElementId = element.id;
	}

	function onElementDrop({ cell }) {
		if (!movingElement || !cell || !canMoveDraftElement({ ...movingElement, ...cell })) {
			finishElementDrag();
			return;
		}

		const source = { x: movingElement.x, y: movingElement.y };
		const targetElement = draftElements.find(({ id, x, y }) => id !== movingElement.id && x === cell.x && y === cell.y);

		movingElement.x = cell.x;
		movingElement.y = cell.y;

		if (targetElement) {
			targetElement.x = source.x;
			targetElement.y = source.y;
		}

		finishElementDrag();
	}

	function finishElementDrag() {
		movingElementId = null;
		hoveredCell = null;
	}

	function onCellClick(cell) {
		if (activeTool.mode === "select") {
			selectedElementIds = [];
			return;
		}

		const targetElement = buildInteractiveElement(cell);
		if (!targetElement || !canPlaceDraftElement(targetElement)) return;

		if (activeTool.mode === "place") {
			const element = {
				...activeTool.element,
				id: createDraftElementId(),
				x: cell.x,
				y: cell.y,
			};

			draftElements.push(element);
			selectedElementIds = [element.id];

			if (isDeviceElement(element)) {
				activeTool = { mode: "select" };
			}
		}

		hoveredCell = null;
	}

	function rotateSelectedElement() {
		if (!selectedElement) return;

		if (selectedElement.type === GRID_ELEMENT_TYPE.WALL) {
			const rotations = WALL_ROTATIONS[selectedElement.kind];
			const currentIndex = rotations.indexOf(selectedElement.rotation);
			selectedElement.rotation = rotations[(currentIndex + 1) % rotations.length];
		} else if (selectedElement.type === GRID_ELEMENT_TYPE.TEXT) {
			const directions = Object.values(TEXT_DIRECTION);
			const currentIndex = directions.indexOf(selectedElement.direction);
			selectedElement.direction = directions[(currentIndex + 1) % directions.length];
		}
	}

	function setSelectedTextAlignment(alignment) {
		if (selectedElement?.type !== GRID_ELEMENT_TYPE.TEXT) return;
		selectedElement.alignment = alignment;
	}

	function deleteSelectedElements() {
		if (!selectedElementIds.length) return;

		const selectedIds = new Set(selectedElementIds);
		draftElements = draftElements.filter(({ id }) => !selectedIds.has(id));
		selectedElementIds = [];
		movingElementId = null;
	}

	watch(
		() => editing.value,
		(isEditing) => {
			if (isEditing) resetEditorState();
		},
		{ immediate: true }
	);
</script>

<style scoped>
	.club-layout,
	.club-layout__grid {
		min-height: 0;
	}
</style>

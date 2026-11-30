<template>
	<div :class="{ 'device-group-header--renaming': renaming }" class="device-group-header align-center ga-2">
		<div class="device-group-header__left d-flex align-center ga-2">
			<span :class="`bg-${group.color || UNGROUPED_COLOR}`" class="device-group-header__marker" />
			<div v-if="renaming" class="device-group-header__editor" @focusout="onEditorFocusout">
				<input
					ref="nameInput"
					v-model="draft"
					:aria-invalid="Boolean(error)"
					:aria-describedby="`group-hint-${group.id}`"
					aria-label="Название группы"
					maxlength="32"
					class="device-group-header__input"
					@keydown.enter.prevent="save"
				/>
				<v-btn
					:disabled="Boolean(error)"
					icon
					size="28"
					color="primary"
					variant="text"
					class="device-group-header__control"
					aria-label="Сохранить название"
					@mousedown.prevent
					@click="save"
				>
					<v-icon icon="check" size="16" />
				</v-btn>
				<v-btn
					icon
					size="28"
					color="caption"
					variant="text"
					aria-label="Отменить переименование"
					@mousedown.prevent
					@click="cancel"
				>
					<v-icon icon="close" size="16" />
				</v-btn>
				<span :id="`group-hint-${group.id}`" :class="error ? 'text-red' : 'text-caption-color'" class="device-group-header__hint" aria-live="polite">
					{{ error || "Enter — сохранить · Esc — отменить" }}
				</span>
			</div>
			<template v-else>
				<span class="device-group-header__name font-weight-semibold text-truncate" :title="group.title" @dblclick="beginRename">{{ group.title }}</span>
				<v-btn v-if="editable" icon="pencil" size="28" variant="text" color="caption" class="device-group-header__icon-btn" aria-label="Переименовать группу" @click="beginRename" />
				<span class="device-group-header__meta text-caption-color">{{ formatDeviceCount(group.devices.length) }}<span v-if="editing && sessionCount"> · {{ formatSessionCount(sessionCount) }}</span></span>
			</template>
		</div>
		<div class="d-flex align-center ga-2">
			<template v-if="editable && !renaming">
				<v-menu v-model="paletteOpen" location="bottom end" :offset="4">
					<template #activator="{ props }">
						<v-btn v-bind="props" :class="{ 'device-group-header__control--pressed': paletteOpen }" icon="mdi:mdi-palette-outline" size="28" class="device-group-header__control device-group-header__icon-btn" aria-label="Цвет группы" />
					</template>
					<v-sheet class="device-group-header__popover pa-3">
						<div class="device-group-header__palette-label text-secondary">Цвет группы</div>
						<div class="device-group-header__palette">
							<v-btn
								v-for="color in groupColors"
								:key="color.tone"
								:color="color.tone"
								:aria-label="color.label"
								:aria-pressed="group.color === color.tone"
								:title="color.label"
								:icon="group.color === color.tone ? 'check' : true"
								size="28"
								rounded="md"
								class="text-on-primary"
								@click="store.setGroupColor(group.id, color.tone)"
							/>
						</div>
					</v-sheet>
				</v-menu>
				<v-btn icon="trash" color="red" variant="tonal" size="28" class="device-group-header__delete device-group-header__icon-btn" title="Удалить группу" aria-label="Удалить группу" @click="emit('remove', group)" />
			</template>
			<v-btn :icon="collapsed ? 'right' : 'down'" :aria-expanded="!collapsed" size="28" class="device-group-header__control device-group-header__icon-btn" aria-label="Свернуть или раскрыть группу" @click="emit('toggle')" />
		</div>
	</div>
</template>

<script setup>
	import { formatDeviceCount, formatSessionCount, hasDeviceSession } from "@/utils/device";
	import { groupColors, UNGROUPED_COLOR, UNGROUPED_ID } from "@/store/devices";

	const props = defineProps({
		group: { type: Object, required: true },
		editing: Boolean,
		collapsed: Boolean,
	});
	const emit = defineEmits(["toggle", "remove"]);
	const store = useDevicesStore();
	const nameInput = ref(null);
	const renamingId = defineModel("renamingId", { type: String, default: null });
	const renaming = $computed(() => renamingId.value === props.group.id);
	let draft = $ref("");
	let paletteOpen = $ref(false);
	const editable = $computed(() => props.editing && props.group.id !== UNGROUPED_ID);
	const error = $computed(() => store.validateGroupTitle(draft, props.group.id));
	const sessionCount = $computed(() => props.group.devices.filter(hasDeviceSession).length);


	function onEditorFocusout(event) {
		if (!event.currentTarget.contains(event.relatedTarget)) save();
	}

	async function beginRename() {
		if (!editable) return;
		draft = props.group.title;
		renamingId.value = props.group.id;
		await nextTick();
		nameInput.value?.focus();
		nameInput.value?.select();
	}

	function save() {
		if (!renaming || error) return;
		store.renameGroup(props.group.id, draft);
		renamingId.value = null;
	}

	function cancel() {
		if (renaming) renamingId.value = null;
	}

	watch(() => props.editing, (editing) => {
		if (!editing) {
			cancel();
			paletteOpen = false;
		}
	});
</script>

<style scoped lang="scss">
	.device-group-header {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		min-height: 48px;
		padding: 12px 12px 8px;

		&--renaming { padding-block: 8px; }

		&__left { min-width: 0; }

		&__editor {
			display: grid;
			grid-template-columns: minmax(0, 260px) 28px 28px minmax(0, 1fr);
			align-items: center;
			gap: 8px;
			flex: 1 1 auto;
			min-width: 0;
		}

		&__hint, &__meta {
			font-size: 12px;
			line-height: 16px;
		}

		&__meta { flex-shrink: 0; }

		.text-caption-color { color: rgb(var(--v-theme-caption)); }

		&__control {
			background: rgba(var(--v-theme-white), 0.102);

			&--pressed { background: rgba(var(--v-theme-white), 0.16); }
		}

		&__icon-btn {
			:deep(.v-icon) { font-size: 16px; }
		}

		&__delete:hover {
			background: rgb(var(--v-theme-red));
			color: rgb(var(--v-theme-on-primary)) !important;
		}

		&__marker {
			flex: 0 0 10px;
			height: 10px;
			border-radius: 3px;
		}

		&__name { font-size: 16px; line-height: 24px; }

		&__popover { width: 222px; }

		&__palette-label {
			font-size: 12px;
			line-height: 16px;
			margin-bottom: 10px;
		}

		&__palette {
			display: grid;
			grid-template-columns: repeat(6, 28px);
			gap: 6px;
		}

		&__input {
			width: 100%;
			min-width: 0;
			height: 32px;
			padding: 0 10px;
			color: inherit;
			font-size: 14px;
			font-weight: 600;
			line-height: 20px;
			caret-color: rgb(var(--v-theme-primary));
			background: rgb(var(--v-theme-device-name-field));
			border: 0;
			border-radius: 8px;
			outline: 2px solid rgb(var(--v-theme-primary));
			clip-path: inset(0 -2px);

			&::selection {
				color: rgb(var(--v-theme-white));
				background: rgba(var(--v-theme-primary), 0.22);
			}

			&[aria-invalid="true"] { outline-color: rgb(var(--v-theme-red)); }
		}

		@media (max-width: 640px) {
			&__editor { grid-template-columns: minmax(0, 1fr) 28px 28px; }
			&__hint { grid-column: 1 / -1; }
			&__meta { display: none; }
		}
	}
</style>

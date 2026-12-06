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
			<v-menu v-if="group.devices.length">
				<template #activator="{ props }">
					<v-btn v-bind="props" icon="power" size="28" variant="text" color="caption" class="device-group-header__icon-btn"
						:title="t('power.group')" :aria-label="t('power.group')" :disabled="store.mode !== 'primary' || store.loading || store.saving" />
				</template>
				<v-list density="compact">
					<device-power-items @action="emit('power', $event)" />
				</v-list>
			</v-menu>
			<v-btn :icon="collapsed ? 'right' : 'down'" :aria-expanded="!collapsed" size="28" class="device-group-header__control device-group-header__icon-btn" aria-label="Свернуть или раскрыть группу" @click="emit('toggle')" />
		</div>
	</div>
</template>

<script setup>
	import { useI18n } from "vue-i18n";
	import DevicePowerItems from "@/components/devices/DevicePowerItems.vue";
	import { useDeviceCatalogStore } from "@/store/deviceCatalog";
	import { formatDeviceCount, formatSessionCount, hasDeviceSession } from "@/utils/device";
	import { UNGROUPED_COLOR, UNGROUPED_ID } from "@/store/devices";

	const props = defineProps({
		group: { type: Object, required: true },
		editing: Boolean,
		collapsed: Boolean,
	});
	const emit = defineEmits(["toggle", "power"]);
	const { t } = useI18n();
	const store = useDeviceCatalogStore();
	const nameInput = ref(null);
	const renamingId = defineModel("renamingId", { type: String, default: null });
	const renaming = $computed(() => renamingId.value === props.group.id);
	let draft = $ref("");
	const editable = $computed(() => store.mode === "primary" && props.editing && props.group.id !== UNGROUPED_ID);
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

	async function save() {
		if (!renaming || error || store.saving) return;
		const id = props.group.id;
		if (draft.trim() === props.group.title || await store.renameGroup(id, draft)) {
			if (renamingId.value === id) renamingId.value = null;
		}
	}

	function cancel() {
		if (renaming) renamingId.value = null;
	}

	watch(() => props.editing, (editing) => {
		if (!editing) {
			cancel();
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
		}

		&__icon-btn {
			:deep(.v-icon) { font-size: 16px; }
		}

		&__marker {
			flex: 0 0 10px;
			height: 10px;
			border-radius: 3px;
		}

		&__name { font-size: 16px; line-height: 24px; }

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

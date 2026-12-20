<template>
	<v-dialog v-model="groupDialog" :persistent="savingGroup" max-width="440">
		<v-card color="menu" :title="t(editingGroupId ? 'software.gameGroups.edit' : 'software.gameGroups.create')">
			<form @submit.prevent="saveGroup">
				<v-card-text>
					<v-text-field v-model="groupName" :label="t('software.gameGroups.name')" maxlength="50"
						:disabled="savingGroup" :error-messages="groupError ? [t(groupError)] : []" autofocus @update:model-value="groupError = ''" />
				</v-card-text>
				<v-card-actions>
					<v-spacer />
					<v-btn :disabled="savingGroup" @click="groupDialog = false">{{ t('software.actions.cancel') }}</v-btn>
					<v-btn color="primary" type="submit" :disabled="!groupName.trim()" :loading="savingGroup">
						{{ t(editingGroupId ? 'software.actions.save' : 'software.gameGroups.create') }}
					</v-btn>
				</v-card-actions>
			</form>
		</v-card>
	</v-dialog>
	<v-dialog v-model="moveDialog" :persistent="moving" max-width="440">
		<v-card color="menu" :title="t('software.gameGroups.move')">
			<form @submit.prevent="moveSelection">
				<v-card-text>
					<v-select v-model="targetGroupId" :items="moveTargets" item-title="name" item-value="id"
						:label="t('software.gameGroups.target')" :disabled="moving"
						:error-messages="moveError ? [t(moveError)] : []" @update:model-value="moveError = ''" />
					<p v-if="selected.some(item => item.groupIds?.length > 1)" class="text-body-2">{{ t(programs ? 'software.programGroups.moveHint' : 'software.gameGroups.moveHint') }}</p>
				</v-card-text>
				<v-card-actions>
					<v-spacer />
					<v-btn :disabled="moving" @click="moveDialog = false">{{ t('software.actions.cancel') }}</v-btn>
					<v-btn color="primary" type="submit" :disabled="!targetGroupId" :loading="moving">{{ t('software.gameGroups.moveAction') }}</v-btn>
				</v-card-actions>
			</form>
		</v-card>
	</v-dialog>
</template>

<script setup>
	import { computed, ref } from "vue";
	import { useI18n } from "vue-i18n";
	import { softwareApi, softwareActionError } from "@/api/software";
	import { defaultGameGroup } from "@/helpers/gameGroups";

	const props = defineProps({ selected: { type: Array, required: true }, programs: Boolean });
	const groups = defineModel({ type: Array, required: true });
	const emit = defineEmits(["saved", "moved"]);
	const { t } = useI18n();
	const groupDialog = ref(false), groupName = ref(""), groupError = ref("");
	const editingGroupId = ref(null), savingGroup = ref(false);
	const moveDialog = ref(false), moving = ref(false), moveError = ref(""), targetGroupId = ref(null);
	const defaultName = computed(() => t("software.gameGroups.other"));
	const moveTargets = computed(() => [{ id: defaultGameGroup, name: defaultName.value }, ...groups.value]);

	function openGroup(group) {
		editingGroupId.value = group?.id ?? null;
		groupName.value = group?.name ?? "";
		groupError.value = "";
		groupDialog.value = true;
	}

	async function saveGroup() {
		const name = groupName.value.trim();
		if (!name || savingGroup.value) return;
		if (name.toLowerCase() === defaultName.value.toLowerCase()) {
			groupError.value = "software.gameGroups.duplicate";
			return;
		}
		savingGroup.value = true;
		try {
			const group = await softwareApi.saveGroup(name, editingGroupId.value, props.programs ? 2 : 1);
			groups.value = editingGroupId.value
				? groups.value.map(previous => previous.id === group.id ? group : previous)
				: [...groups.value, group];
			groupDialog.value = false;
			emit("saved");
		} catch (error) { groupError.value = softwareActionError(error); }
		finally { savingGroup.value = false; }
	}

	function openMove() {
		targetGroupId.value = null;
		moveError.value = "";
		moveDialog.value = true;
	}

	async function moveSelection() {
		const ids = props.selected.filter(item => !item.draft).map(item => item.id);
		if (!ids.length || !targetGroupId.value || moving.value) return;
		const groupId = targetGroupId.value === defaultGameGroup ? null : targetGroupId.value;
		const move = props.programs ? softwareApi.movePrograms : softwareApi.moveGames;
		moving.value = true;
		try {
			await move(ids, groupId);
			emit("moved", ids, groupId);
			moveDialog.value = false;
		} catch (error) { moveError.value = softwareActionError(error); }
		finally { moving.value = false; }
	}

	defineExpose({ openGroup, openMove });
</script>

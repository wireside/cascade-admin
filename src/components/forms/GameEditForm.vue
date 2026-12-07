<template>
	<v-form
		validate-on="submit"
		:disabled="disabled"
		class="game-edit-form d-flex flex-column ga-3"
		@submit.prevent="submit"
	>
		<game-basic-data
			v-model:name="name"
			v-model:description="description"
			v-model:group-ids="groupIds"
			:groups="groups"
			:catalog="catalog"
			:disabled="disabled"
			:steam-available="steamAvailable"
			:steam-loading="steamLoading"
			:steam-message="steamMessage"
			@import-steam="emit('import-steam')"
		/>

		<game-media-settings
			v-model:cover="cover"
			v-model:icon="icon"
			:catalog="catalog"
		/>

		<game-launch-settings
			v-model:paths="paths"
			v-model:arguments="launchArguments"
			v-model:run-as-administrator="runAsAdministrator"
			:catalog="catalog"
		/>
		<slot />
	</v-form>
</template>

<script setup>
	defineProps({ groups: Array, catalog: Boolean, disabled: Boolean, steamAvailable: Boolean, steamLoading: Boolean, steamMessage: String });
	const emit = defineEmits(["submit", "import-steam"]);

	const name = defineModel("name", { type: String, default: "" });
	const description = defineModel("description", { type: String, default: "" });
	const groupIds = defineModel("groupIds", { type: Array, required: true });
	const cover = defineModel("cover", { type: String, default: "" });
	const icon = defineModel("icon", { type: String, default: "" });
	const paths = defineModel("paths", { type: Array, required: true });
	const launchArguments = defineModel("arguments", { type: String, default: "" });
	const runAsAdministrator = defineModel("runAsAdministrator", { type: Boolean, default: false });

	async function submit(event) {
		const result = await event;
		if (result.valid) emit("submit");
	}
</script>

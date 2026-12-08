<template>
	<button
		:class="[
			'game-media-uploader position-relative d-flex flex-column align-center justify-center rounded-md bg-white bg-opacity-2 text-white',
			portrait && 'game-media-uploader--portrait',
		]"
		type="button"
		:aria-label="link ? title : undefined"
		@click="open"
	>
		<img
			v-if="model"
			:src="model"
			alt=""
			class="game-media-uploader__image position-absolute w-100 h-100"
		/>
		<div
			v-else
			class="position-relative d-flex flex-column align-center"
		>
			<v-icon
				:icon="portrait ? 'image' : 'image'"
				size="20"
				class="opacity-50 mb-2"
			/>
			<span class="opacity-50">{{ link ? $t("software.media.enterImageUrl") : title }}</span>
			<span v-if="!link" class="opacity-40 mt-1">{{ requirements }}</span>
		</div>

		<input
			v-if="!link"
			ref="fileInput"
			type="file"
			accept="image/png,image/jpeg,image/webp"
			hidden
			@change="selectFile"
		/>
	</button>
	<v-dialog v-if="link" v-model="linkDialog" max-width="440">
		<v-card color="menu" :title="$t('software.media.imageUrl')">
			<v-form @submit.stop.prevent="saveLink">
				<v-card-text><v-text-field v-model="draftLink" label="URL" autofocus /></v-card-text>
				<v-card-actions>
					<v-spacer />
					<v-btn @click="linkDialog = false">{{ $t('software.actions.cancel') }}</v-btn>
					<v-btn color="primary" type="submit">{{ $t('software.actions.save') }}</v-btn>
				</v-card-actions>
			</v-form>
		</v-card>
	</v-dialog>
</template>

<script setup>
	const model = defineModel({ type: String, default: "" });

	const props = defineProps({
		link: Boolean,
		title: {
			type: String,
			required: true,
		},
		requirements: {
			type: String,
			required: true,
		},
		portrait: {
			type: Boolean,
			default: false,
		},
	});

	let fileInput = $ref(null);
	let linkDialog = $ref(false);
	let draftLink = $ref("");
	let objectUrl = "";

	function open() {
		if (!props.link) return fileInput?.click();
		draftLink = model.value;
		linkDialog = true;
	}

	function saveLink() {
		model.value = draftLink.trim();
		linkDialog = false;
	}

	const selectFile = (event) => {
		const [file] = event.target.files || [];
		if (!file) return;

		if (objectUrl) URL.revokeObjectURL(objectUrl);
		objectUrl = URL.createObjectURL(file);
		model.value = objectUrl;
	};

	onBeforeUnmount(() => {
		if (objectUrl) URL.revokeObjectURL(objectUrl);
	});
</script>

<style scoped lang="scss">
	.game-media-uploader {
		width: 351px;
		height: 200px;
		aspect-ratio: 16 / 9;
		border: 1px dashed rgba(255, 255, 255, 0.1);
		font: inherit;
		font-size: 12px;
		line-height: 1.2;
		cursor: pointer;

		&--portrait {
			width: 181px;
			height: 270px;
			aspect-ratio: 2 / 3;
		}

		&__image {
			inset: 0;
			object-fit: cover;
			border-radius: inherit;
		}
	}
</style>

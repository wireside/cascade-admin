<template>
	<v-btn
		:ripple="false"
		:aria-expanded="open"
		class="nav-sub-menu justify-start px-3 opacity-100 font-weight-regular"
		color="content-secondary"
		variant="text"
		height="36"
		rounded="md"
		@click="open = !open"
	>
		<div class="d-flex align-center w-100">
			<v-icon
				:icon="icon"
				size="16"
				class="mr-2 text-muted"
			/>
			<span>{{ label }}</span>
			<v-icon :icon="open ? 'down' : 'right'" size="14" class="ml-auto" />
		</div>
	</v-btn>

	<div v-if="open">
		<div
			v-if="items"
			class="nav-sub-menu__links d-flex w-100 flex-column"
		>
			<nav-link
				v-for="i in items"
				:key="i.label"
				:to="i.to"
				:label="i.label"
				secondary
			/>
		</div>
		<slot
			v-else
			:open="open"
		/>
	</div>
</template>

<script setup>
	const props = defineProps({
		label: {
			type: String,
			default: null,
		},
		icon: {
			type: String,
			default: null,
		},
		items: {
			type: [Array],
			default: null,
		},
	});

	const route = useRoute();
	const hasActiveChild = (path) =>
		props.items?.some((item) => item.to && (path === item.to || path.startsWith(`${item.to}/`)));

	let open = $ref(true);

	watch(
		() => route.path,
		(path) => {
			if (hasActiveChild(path)) {
				open = true;
			}
		}
	);
</script>

<style scoped lang="scss">
	.nav-sub-menu {
		:deep(.v-btn__content) { width: 100%; }

		&__links { gap: 2px; }
	}
</style>

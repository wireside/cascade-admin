<template>
	<div class="s-page-toolbar d-flex align-center justify-space-between ga-4 flex-wrap">
		<div class="d-flex align-center ga-2 flex-wrap">
			<v-btn
				variant="flat"
				height="44"
				rounded="md"
				class="px-4 bg-white bg-opacity-5 text-white"
			>
				<v-icon
					icon="users-three"
					size="16"
					class="mr-2"
				/>
				<span>{{ $t('clients.title') }}</span>
				<s-badge
					:label="clientsCount"
					tone="primary"
					class="ml-2"
					bg-opacity="20"
				/>
			</v-btn>

			<v-btn
				variant="flat"
				height="44"
				rounded="md"
				class="px-4 bg-white bg-opacity-5 text-white"
			>
				<v-icon
					icon="user-minus"
					size="16"
					class="mr-2"
				/>
				<span>{{ $t('clients.blocked') }}</span>
				<s-badge
					label="—"
					tone="red"
					class="ml-2"
					bg-opacity="25"
				/>
			</v-btn>

			<s-search-bar
				v-model="search"
				:placeholder="$t('clients.search')"
				width="300"
				height="44"
			/>
		</div>

		<div class="d-flex align-center ga-2 flex-wrap">
			<v-btn v-if="hasSelectedClients" color="primary" height="44" :disabled="depositDisabled" @click="emit('deposit')">
				{{ $t('clients.deposit.action') }}
			</v-btn>
			<template v-if="hasSelectedClients">
				<v-btn
					variant="flat"
					color="red"
					disabled
					height="44"
					rounded="md"
					class="px-4 bg-opacity-25 text-red"
				>
					<v-icon
						icon="prohibit"
						size="16"
						class="mr-2"
					/>
					{{ $t('clients.removeFromGroup') }}
				</v-btn>

				<v-btn
					variant="flat"
					color="primary"
					height="44"
					rounded="md"
					class="px-4 text-background"
				@click="emit('add-to-group')"
				>
					<v-icon
						icon="plus"
						size="16"
						class="mr-2"
					/>
				{{ $t('clients.addToGroup') }}
					<v-icon
						icon="down"
						size="16"
						class="ml-1"
					/>
				</v-btn>
			</template>

			<v-btn
				icon="clock-counter-clockwise"
				variant="flat"
				size="40"
				rounded="md"
				class="text-white bg-white bg-opacity-5"
				:aria-label="$t('clients.refresh')"
				@click="emit('refresh')"
			/>
		</div>
	</div>
</template>

<script setup>
	const emit = defineEmits(["deposit", "refresh", "add-to-group"]);
	const search = defineModel("search", {
		type: String,
		default: "",
	});

	defineProps({
		clientsCount: {
			type: Number,
			default: 0,
		},
		depositDisabled: Boolean,
		hasSelectedClients: {
			type: Boolean,
			default: false,
		},
	});
</script>

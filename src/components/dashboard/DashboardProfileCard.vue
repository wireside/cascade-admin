<template>
	<s-dashboard-panel
		class="profile-card"
		width="207"
	>
		<v-row
			v-if="testStore.loading"
			class="flex-column align-center justify-center profile-card"
		>
			<v-col class="d-inline-flex flex-column justify-center">
				<v-skeleton-loader
					type="avatar, text, text, chip"
					height="154"
				/>
			</v-col>
		</v-row>

		<div
			v-else
			class="d-flex flex-column align-center"
		>
			<v-avatar
				size="74"
				color="primary"
				class="mb-3"
			>
				<v-icon
					icon="user"
					size="38"
				/>
			</v-avatar>
			<span class="profile-card__name font-weight-medium mb-1">Админов А.</span>
			<span class="opacity-60 mb-3">+7 (999) 999 90-99</span>
			<div class="profile-card__badge bg-primary">
				<v-icon
					icon="clock mr-1"
					size="14"
				/>
				<span class="text-background">{{ now }}</span>
			</div>
		</div>
	</s-dashboard-panel>
</template>

<script setup>
	const testStore = useTestStore();
	import { computed, ref, onMounted, onUnmounted } from "vue";
	import { useI18n } from "vue-i18n";
	const { locale } = useI18n();

	const currentDate = ref(new Date());
	const now = computed(() => {
		const date = currentDate.value;
		const dayMonth = new Intl.DateTimeFormat(locale.value, { day: "2-digit", month: "short" }).format(date);
		const time = new Intl.DateTimeFormat(locale.value, { hour: "2-digit", minute: "2-digit", hour12: false }).format(date);

		return `${dayMonth} ${time}`;
	});

	let timer = null;
	onMounted(() => {
		const msToNextMinute = (60 - new Date().getSeconds()) * 1000;

		timer = setTimeout(() => {
			currentDate.value = new Date();
			timer = setInterval(() => (currentDate.value = new Date()), 60_000);
		}, msToNextMinute);
	});
	onUnmounted(() => {
		if (timer) clearTimeout(timer);
	});
</script>

<style lang="scss">
	.profile-card {
		&__name {
			font-size: 18px;
		}

		&__badge {
			padding: 5px 10px;
			border-radius: 6px !important;
		}
	}
</style>

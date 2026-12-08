<template>
	<s-dashboard-panel
		:title="$t('clients.active')"
		icon="lightning"
		width="752"
	>
		<template #header-action>
			<v-btn-toggle
				v-model="activeClientTab"
				class="rounded-md h-100 pa-1 bg-white bg-opacity-5 d-flex ga-1 text-white"
				mandatory
				selected-class="bg-primary"
				color="black"
			>
				<v-btn
					v-for="tab in clientTabs"
					:key="tab"
					:value="tab"
					:ripple="null"
					height="28"
					class="rounded-md"
					variant="plain"
				>
					{{ $t(tab) }}
				</v-btn>
			</v-btn-toggle>
		</template>

		<s-data-table
			:columns="clientColumns"
			:rows="clientRows"
			:loading="loading"
			table-height="312"
		/>
	</s-dashboard-panel>
</template>

<script setup>
	import { useI18n } from "vue-i18n";
	const { t, locale } = useI18n();
	const testStore = useTestStore();

	let activeClientTab = $ref("dashboard.period.day");

	const loading = computed(() => testStore.loading);

	const clientTabs = ["dashboard.period.day", "dashboard.period.week"];
	const clientColumns = computed(() => [
		{ key: "nickname", label: t("dashboard.nickname"), width: { maxChars: 18 }, strong: true },
		{ key: "spent", label: t("dashboard.spent"), width: { maxChars: 12 } },
		{ key: "hours", label: t("dashboard.totalHours"), width: { maxChars: 12 } },
		{ key: "lastVisit", label: t("dashboard.lastVisit"), width: { maxChars: 16 } },
	]);
	const lastVisit = computed(() => new Intl.DateTimeFormat(locale.value, { day: "numeric", month: "short", year: "numeric" }).format(new Date(2026, 1, 22)));
	const clientRows = computed(() => [
		{ nickname: "hatekilla", spent: "1 372 ₽", hours: t("dashboard.hoursAbove", { count: 1 }), lastVisit: lastVisit.value },
		{ nickname: "hatekilla", spent: "1 372 ₽", hours: t("dashboard.hoursAbove", { count: 1 }), lastVisit: lastVisit.value },
		{ nickname: "hatekilla", spent: "1 372 ₽", hours: t("dashboard.hoursAbove", { count: 1 }), lastVisit: lastVisit.value },
		{ nickname: "hatekilla", spent: "1 372 ₽", hours: t("dashboard.hoursAbove", { count: 1 }), lastVisit: lastVisit.value },
		{ nickname: "hatekilla", spent: "1 372 ₽", hours: t("dashboard.hoursAbove", { count: 1 }), lastVisit: lastVisit.value },
	]);
</script>

<style scoped lang="scss">
	.s-dashboard-panel {
		padding-bottom: 0;
	}
</style>

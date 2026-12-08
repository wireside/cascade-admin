<template>
	<s-dashboard-panel
		:title="$t('dashboard.sales')"
		icon="clock-counter-clockwise"
	>
		<template #header-action>
			<v-btn-toggle
				v-model="activeSalesTab"
				class="rounded-md h-100 pa-1 bg-white bg-opacity-5 d-flex ga-1 text-white"
				mandatory
				selected-class="bg-primary"
				color="black"
			>
				<v-btn
					v-for="tab in salesTabs"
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
			:columns="salesColumnsConfig"
			:rows="salesRows"
			:loading="loading"
			table-height="312"
		/>
	</s-dashboard-panel>
</template>

<script setup>
	import { useI18n } from "vue-i18n";
	const { t } = useI18n();
	const testStore = useTestStore();

	let activeSalesTab = $ref("dashboard.products");

	const loading = $computed(() => testStore.loading);

	const salesTabs = ["dashboard.products", "rates.title", "dashboard.services"];

	const salesColumnsConfig = computed(() => [
		{ key: "name", label: t("dashboard.nickname"), width: { maxChars: 22 }, strong: true },
		{ key: "quantity", label: t("dashboard.quantity"), width: { maxChars: 10 } },
		{ key: "amount", label: t("dashboard.cost"), width: { maxChars: 10 } },
	]);
	const salesRows = [
		{ name: "Monster Rio Punch", quantity: "3", amount: "375 ₽" },
		{ name: "Adrenaline Extra 0,449", quantity: "2", amount: "205 ₽" },
		{ name: "Салат Куриный BBQ", quantity: "1", amount: "310 ₽" },
		{ name: "Рис с курицей и овощами", quantity: "1", amount: "380 ₽" },
		{ name: "Рис с курицей и овощами", quantity: "1", amount: "380 ₽" },
	];
</script>

<style scoped lang="scss">
	.s-dashboard-panel {
		padding-bottom: 0 !important;
	}
</style>

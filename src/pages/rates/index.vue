<template>
	<div class="d-flex flex-column">
		<rates-toolbar
			v-model="activeView"
			:disabled="tariffEditorLocked"
			:reserve="tariffReserve"
			@add-type="addDayType"
			@add-rate="tariffsPanel?.addTariff()"
		/>

		<rates-tariffs-panel v-if="activeView === 'rates'" ref="tariffsPanel" @lock-change="tariffEditorLocked = $event" @reserve-change="tariffReserve = $event" />
		<template v-else>
			<rates-day-types-panel
				v-model="selectedDayType"
				:year="calendarYear"
			/>

			<rates-year-calendar
				v-model:year="calendarYear"
				@day-click="toggleSelectedDayType"
			/>
		</template>
	</div>
</template>

<script setup>
	import { useI18n } from "vue-i18n";
	import { computed, ref } from "vue";
	import { useRoute, useRouter } from "vue-router";
	import { useDayTypesStore } from "@/store/dayTypes";

	const { t } = useI18n();
	const dayTypesStore = useDayTypesStore();

	const route = useRoute(), router = useRouter();
	const tariffsPanel = ref(null);
	const tariffEditorLocked = ref(false);
	const tariffReserve = ref(false);
	const activeView = computed({
		get: () => route.query.view === "rates" ? "rates" : "calendar",
		set: (view) => router.replace({ query: { ...route.query, view } }),
	});
	let selectedDayType = $ref(null);
	let calendarYear = $ref(new Date().getFullYear());

	const addDayType = () => {
		dayTypesStore.addDayType({
			name: t("rates.dayTypes.unnamed"),
			color: "#8D5CFC",
			discount: 0,
			schedule: {
				weekdays: [],
				dates: [],
			},
		});
	};

	const toggleSelectedDayType = ({ date }) => {
		if (!selectedDayType) {
			return;
		}

		dayTypesStore.toggleDayTypeForDate(selectedDayType, date);
	};
</script>

<route lang="yaml">
meta:
  layout: default
  title: Тарифы
  titleKey: rates.title
  icon: game-controller
</route>

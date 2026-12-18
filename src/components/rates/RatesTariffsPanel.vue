<template>
	<section class="d-flex flex-column ga-4" :aria-label="t('rates.catalog.title')">
		<div class="d-flex align-center flex-wrap ga-3">
			<v-select
				:model-value="state.reserve ? state.organizations[0]?.id : state.organizationId"
				:items="organizationOptions"
				item-title="name"
				item-value="id"
				:label="t('rates.fields.organization')"
				hide-details
				:loading="state.loadingOrganizations"
				:disabled="state.reserve || locked || state.loadingOrganizations"
				class="flex-grow-1"
				@update:model-value="loadCatalog($event, 1)"
			/>
			<v-btn :disabled="busy || actionBlocked || Boolean(editor.state.deleteTarget)" :loading="state.loadingCatalog" @click="refresh">{{ t('rates.actions.refresh') }}</v-btn>
		</div>
		<v-alert v-if="state.reserve && !state.catalogError" type="info" variant="tonal">{{ t('rates.catalog.reserve') }}</v-alert>
		<v-alert v-if="!state.reserve && !busy && !state.catalogError && state.organizationError" type="warning" variant="tonal">
			{{ t('rates.catalog.organizationsFailed', { error: state.organizationError }) }}
			<v-btn variant="text" :disabled="state.loadingOrganizations" @click="loadOrganizations">{{ t('rates.actions.retry') }}</v-btn>
		</v-alert>
		<v-alert v-if="state.catalogError" type="error" variant="tonal" role="alert">
			{{ state.catalogError }}
			<v-btn v-if="state.reserveGrantRequired" to="/auth?admin=tariffs" variant="text">{{ t('rates.actions.signInToAdmin') }}</v-btn>
			<v-btn v-else variant="text" :disabled="busy" @click="refresh">{{ t('rates.actions.reload') }}</v-btn>
		</v-alert>
		<v-progress-linear v-if="state.loadingCatalog" indeterminate :aria-label="t('rates.catalog.loading')" />
		<template v-else-if="!state.catalogError">
			<p v-if="!state.tariffs.length" class="text-secondary py-6">
				{{ t(state.organizationId ? 'rates.catalog.emptyOrganization' : 'rates.catalog.empty') }}
			</p>
			<template v-else>
				<v-table hover class="rounded-lg bg-panel">
					<thead><tr><th>{{ t('rates.fields.organization') }}</th><th>{{ t('rates.fields.name') }}</th><th>{{ t('rates.fields.price') }}</th><th>{{ t('rates.fields.duration') }}</th><th class="text-center">{{ t('rates.fields.restriction') }}</th><th><span class="d-sr-only">{{ t('rates.fields.settings') }}</span></th></tr></thead>
					<tbody>
						<tr v-for="tariff in state.tariffs" :key="tariff.id">
							<td>{{ organizationName(tariff.organizationId) }}</td>
							<td class="font-weight-medium">{{ tariff.name }}</td>
							<td class="text-no-wrap">{{ formatPrice(tariff.price) }}</td>
							<td>{{ formatTariffDuration(tariff.duration) }}</td>
							<td>
								<div class="d-flex justify-center">
									<rates-tariff-restriction :restriction="state.restrictions[tariff.id]" :name="tariff.name" />
								</div>
							</td>
							<td class="text-right text-no-wrap">
								<v-btn data-tariff-editor-trigger class="me-2" :disabled="actionBlocked || Boolean(editor.state.deleteTarget) || (state.reserve ? !state.restrictions[tariff.id]?.canEdit : state.loadingOrganizations || Boolean(state.organizationError))" :aria-label="t('rates.catalog.editLabel', { name: tariff.name })" color="button" variant="flat" @click="editTariff(tariff)">{{ t('rates.actions.edit') }}</v-btn>
								<v-btn :disabled="state.reserve || actionBlocked || Boolean(editor.state.deleteTarget)" :aria-label="t('rates.catalog.deleteLabel', { name: tariff.name })" color="button" variant="flat" @click="askDelete(tariff)">{{ t('rates.actions.delete') }}</v-btn>
							</td>
						</tr>
					</tbody>
				</v-table>
				<div class="d-flex align-center justify-space-between flex-wrap ga-2">
					<span class="text-secondary">{{ t('rates.catalog.total', { total: state.total }) }}</span>
					<div class="d-flex align-center ga-3">
						<v-btn :disabled="locked || state.page <= 1" @click="loadCatalog(state.organizationId, state.page - 1)">{{ t('rates.actions.previous') }}</v-btn>
						<span>{{ t('rates.catalog.page', { page: state.page, pages: state.pages }) }}</span>
						<v-btn :disabled="locked || state.page >= state.pages" @click="loadCatalog(state.organizationId, state.page + 1)">{{ t('rates.actions.next') }}</v-btn>
					</div>
				</div>
			</template>
		</template>

		<v-alert v-if="editor.state.ready && editor.dirty.value" type="info" variant="tonal">
			{{ t('rates.catalog.unsaved') }}
		</v-alert>
		<rates-tariff-editor :model="editor" :organizations="state.organizations" @changed="afterChange" @deleted="afterDelete" />
	</section>
</template>

<script setup>
	import { useCentralRecovery } from "@/composables/useCentralRecovery";
	import { useI18n } from "vue-i18n";
	import { useTimeoutPoll } from "@vueuse/core";
	import { computed, onBeforeUnmount, onMounted, watch } from "vue";
	import { useRoute, useRouter } from "vue-router";
	import RatesTariffRestriction from "./RatesTariffRestriction.vue";
	import { formatTariffDuration } from "@/helpers/tariffDuration";
	import { createTariffEditorModel } from "@/composables/useTariffEditor";
	import { createTariffCatalogModel } from "@/composables/useTariffCatalog";
	const { t, n } = useI18n();

	const emit = defineEmits(["lock-change", "reserve-change"]);
	const route = useRoute();
	const router = useRouter();
	const model = createTariffCatalogModel();
	const editor = createTariffEditorModel();
	const { state, busy, loadOrganizations, loadCatalog } = model;
	const actionBlocked = computed(() => editor.state.saving || editor.state.deleting);
	const locked = computed(() => busy.value || editor.state.open || Boolean(editor.state.deleteTarget));
	const organizationOptions = computed(() => state.reserve ? state.organizations : [{ id: "", name: t("rates.catalog.allOrganizations") }, ...state.organizations]);
	const organizationName = (id) => state.organizations.find((organization) => organization.id === id)?.name || t("rates.fields.organization");
	const formatPrice = (price) => n(price, "price");
	const refresh = () => loadCatalog();
	useCentralRecovery(() => loadCatalog(state.organizationId, state.page, { background: true }), () => locked.value);
	useTimeoutPoll(async () => {
		if (state.reserve && !locked.value) await loadCatalog(state.organizationId, state.page, { background: true });
	}, 5000);

	function addTariff() {
		if (!state.reserve && !locked.value && !state.organizationError) return editor.open(null, state.organizationId);
	}
	defineExpose({ addTariff });

	function editTariff(tariff) {
		return state.reserve ? editor.openCached(tariff, state.restrictions[tariff.id]) : editor.open(tariff);
	}

	function askDelete(tariff) {
		const result = editor.askDelete(tariff);
		if (result) afterChange(result);
	}

	async function afterChange(result) {
		const page = state.tariffs.some((tariff) => tariff.id === result.id) ? state.page : 1;
		await loadCatalog(state.organizationId, page);
	}
	async function afterDelete() {
		await loadCatalog(state.organizationId, state.page);
	}

	watch(locked, (value) => emit("lock-change", value), { immediate: true });
	watch(() => state.reserve, value => emit("reserve-change", value));
	watch(() => [state.organizationId, state.page, state.loadingCatalog], () => {
		if (state.loadingCatalog) return;
		router.replace({ query: {
			...route.query, organizationId: state.organizationId || undefined,
			tariffPage: state.page > 1 ? String(state.page) : undefined, tariffId: undefined,
		} });
	});

	onMounted(() => {
		const page = Number(route.query.tariffPage);
		loadOrganizations();
		loadCatalog(typeof route.query.organizationId === "string" ? route.query.organizationId : "",
			Number.isSafeInteger(page) && page > 0 ? page : 1);
	});
	onBeforeUnmount(() => {
		model.dispose();
		editor.dispose();
		emit("lock-change", false);
		emit("reserve-change", false);
	});
</script>

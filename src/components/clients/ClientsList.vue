<template>
	<div class="clients-list d-flex flex-column ga-4">
		<clients-toolbar
			v-model:search="searchQuery"
			:clients-count="catalog.state.total"
			:has-selected-clients="selectedClients.length > 0"
			:deposit-disabled="selectedClients.length !== 1 || catalog.state.loading || deposit.state.saving"
			@deposit="openDeposit"
			@add-to-group="showGroupNotice = true"
			@refresh="loadPage(catalog.state.page)"
		/>
		<v-alert v-if="showGroupNotice" type="info" variant="tonal" density="compact" closable @click:close="showGroupNotice = false">
			{{ t('clients.addToGroupUnavailable') }}
		</v-alert>
		<client-balance-dialog :model="deposit" @saved="loadPage(catalog.state.page)" />
		<v-alert v-if="deposit.state.successName" type="success" variant="tonal" density="compact">
			{{ t('clients.deposit.success', { name: deposit.state.successName }) }}
		</v-alert>
		<v-alert v-if="catalog.state.errorKey" type="error" variant="tonal" density="compact">{{ t(catalog.state.errorKey) }}</v-alert>

		<s-data-table
			v-model="selectedClients"
			:page="catalog.state.page"
			@update:page="loadPage"
			v-model:sort-by="sortBy"
			v-model:sort-direction="sortDirection"
			:loading="catalog.state.loading"
			:columns="columns"
			:rows="clients"
			:server-items-length="catalog.state.total"
			:items-per-page="itemsPerPage"
			:row-border="false"
			table-height="calc(100vh - 260px)"
			tone="primary"
			selectable
			pagination
		>
			<template #cell-status>
				<s-status :label="t('clients.status.active')" tone="success" />
			</template>
			<template #footer="{ page: currentPage, totalPages, setPage, previousPage, nextPage }">
				<div class="d-flex align-center justify-space-between ga-4 mt-3 flex-wrap">
					<div class="text-white opacity-50">
						{{ t('clients.pageDepositTotal') }}
						<span class="text-white opacity-100 font-weight-bold">{{ formattedTotalDeposit }}</span>
					</div>

					<div class="d-flex align-center ga-1">
						<v-btn
							icon="chevron-left"
							:aria-label="t('clients.previousPage')"
							variant="text"
							color="white"
							size="32"
							:disabled="currentPage <= 1"
							@click="previousPage"
						/>

						<template
							v-for="(item, itemIdx) in getPaginationItems(currentPage, totalPages)"
							:key="`${item}-${itemIdx}`"
						>
							<div
								v-if="item === paginationDivider"
								class="px-2 text-white opacity-50"
							>
								...
							</div>
							<v-btn
								v-else
								:variant="item === currentPage ? 'flat' : 'text'"
								:color="item === currentPage ? 'primary' : 'white'"
								rounded="md"
								size="32"
								:class="item === currentPage ? 'text-background' : 'text-white opacity-50'"
									:aria-label="t('common.pagination.page', { page: item })"
									:aria-current="item === currentPage ? 'page' : undefined"
								@click="setPage(item)"
							>
								{{ item }}
							</v-btn>
						</template>

						<v-btn
							icon="right"
							:aria-label="t('clients.nextPage')"
							variant="text"
							color="white"
							size="32"
							:disabled="currentPage >= totalPages"
							@click="nextPage"
						/>
					</div>
				</div>
			</template>
		</s-data-table>
	</div>
</template>

<script setup>
	import { useCentralRecovery } from "@/composables/useCentralRecovery";
	import { computed, onMounted, onBeforeUnmount, ref, watch } from "vue";
	import { useI18n } from "vue-i18n";
	import { useClientsCatalog } from "@/composables/useClientsCatalog";
	import { useClientDeposit } from "@/composables/useClientDeposit";
	const { t, locale } = useI18n();
	const catalog = useClientsCatalog();
	const deposit = useClientDeposit();

	const selectedClients = ref([]);
	const showGroupNotice = ref(false);
	const searchQuery = ref("");
	const sortBy = ref("");
	const sortDirection = ref("asc");
	const serverSortKeys = { nickname: "userName", phone: "phone", depositAmount: "balance" };
	let serverSort = { sortBy: "", sortDirection: "asc" };

	const itemsPerPage = 16;
	let searchTimer;
	const paginationDivider = "divider";

	const columns = computed(() => [
		{ key: "nickname", label: t("clients.columns.nickname"), width: "12%", strong: true },
		{ key: "status", label: t("clients.columns.status"), width: "11%", sortable: false },
		{ key: "phone", label: t("clients.columns.phone"), width: "15%", strong: true },
		{ key: "discount", label: t("clients.columns.discount"), width: "8%" },
		{ key: "deposit", label: t("clients.columns.deposit"), width: "10%", sortKey: "depositAmount" },
		{ key: "group", label: t("clients.columns.group"), width: "10%" },
		{ key: "lastVisit", label: t("clients.columns.lastVisit"), width: "12%", strong: true },
		{ key: "registration", label: t("clients.columns.registration"), width: "16%" },
	]);

	const clients = computed(() => catalog.state.users.map(user => ({
		id: user.id, nickname: user.userName, phone: user.phone,
		discount: "—", group: "—", lastVisit: "—", registration: "—",
		deposit: { label: formatMoney(user.balance, false), tone: "purple" }, depositAmount: user.balance,
	})));

	const totalDeposit = computed(() => {
		return clients.value.reduce((sum, client) => sum + client.depositAmount, 0);
	});

	const formattedTotalDeposit = computed(() => formatMoney(totalDeposit.value));

	function loadPage(page = 1) {
		clearTimeout(searchTimer);
		selectedClients.value = [];
		return catalog.load({ page, pageSize: itemsPerPage, search: searchQuery.value, ...serverSort });
	}
	function openDeposit() {
		if (selectedClients.value.length === 1 && !catalog.state.loading)
			deposit.open(catalog.state.users.find(user => user.id === selectedClients.value[0].id));
	}
	watch(searchQuery, () => {
		clearTimeout(searchTimer);
		catalog.cancel();
		searchTimer = setTimeout(() => loadPage(), 300);
	});
	watch([sortBy, sortDirection], ([key, direction]) => {
		const serverKey = serverSortKeys[key];
		if (serverKey) serverSort = { sortBy: serverKey, sortDirection: direction };
		if (serverKey || catalog.state.page !== 1) void loadPage();
	});
	onMounted(() => loadPage());
	useCentralRecovery(() => loadPage(catalog.state.page), () => catalog.state.loading || deposit.state.saving);
	onBeforeUnmount(() => { clearTimeout(searchTimer); catalog.dispose(); deposit.dispose(); });

	function formatMoney(value, withCurrency = true) {
		return (
			new Intl.NumberFormat(locale.value, {
				minimumFractionDigits: 2,
				maximumFractionDigits: 2,
			}).format(value) + (withCurrency ? "₽" : "")
		);
	}

	function getPaginationItems(currentPage, totalPages) {
		if (totalPages <= 7) {
			return Array.from({ length: totalPages }, (_, index) => index + 1);
		}

		if (currentPage <= 4) {
			return [1, 2, 3, 4, 5, paginationDivider, totalPages];
		}

		if (currentPage >= totalPages - 3) {
			return [1, paginationDivider, totalPages - 4, totalPages - 3, totalPages - 2, totalPages - 1, totalPages];
		}

		return [1, paginationDivider, currentPage - 1, currentPage, currentPage + 1, paginationDivider, totalPages];
	}
</script>

<style scoped lang="scss">
	.clients-list {
		min-height: calc(100vh - 128px);
	}
</style>

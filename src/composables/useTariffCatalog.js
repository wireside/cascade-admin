import { computed, reactive } from "vue";
import { tariffError, tariffMessage } from "@/helpers/tariffMessage";
import { tariffApi } from "@/api/tariffs";

export function createTariffCatalogModel(api = tariffApi) {
	const state = reactive({
		organizations: [], organizationId: "", page: 1, pages: 0, total: 0, tariffs: [], restrictions: {},
		loadingOrganizations: false, loadingCatalog: false, organizationError: tariffMessage(), catalogError: tariffMessage(), reserve: false,
		reserveGrantRequired: false,
	});
	let catalogRequest = 0;
	let organizationRequest = 0;
	let disposed = false;
	const busy = computed(() => state.loadingCatalog);

	async function loadOrganizations() {
		const request = ++organizationRequest;
		state.loadingOrganizations = true;
		state.organizationError = "";
		try {
			const organizations = [];
			let page = 1;
			let response;
			do {
				response = await api.getOrganizations(page++);
				if (disposed || request !== organizationRequest) return;
				organizations.push(...response.items);
			} while (page <= response.pages);
			if (!state.reserve) state.organizations = organizations;
		} catch (error) {
			if (!disposed && request === organizationRequest) state.organizationError = tariffError(error);
		} finally {
			if (!disposed && request === organizationRequest) state.loadingOrganizations = false;
		}
	}

	function showCachedCatalog(cached, page) {
		if (!cached?.organization?.id || !Array.isArray(cached.items)) throw new Error("Invalid cached tariff catalog");
		state.reserve = true;
		state.organizations = [cached.organization];
		state.total = cached.items.length;
		state.pages = Math.ceil(cached.items.length / 20);
		state.page = Math.min(page, Math.max(1, state.pages));
		const visible = cached.items.slice((state.page - 1) * 20, state.page * 20);
		state.tariffs = visible.map(({ tariff }) => tariff);
		state.restrictions = Object.fromEntries(visible.map(({ tariff, enabled, weekdays, canEdit }) =>
			[tariff.id, { enabled, weekdays, canEdit, error: "" }]));
		state.catalogError = "";
		state.reserveGrantRequired = false;
	}

	async function loadCatalog(organizationId = state.organizationId, page = state.page, { background = false } = {}) {
		if (disposed) return;
		const request = ++catalogRequest;
		const isCurrent = () => !disposed && request === catalogRequest;
		state.organizationId = organizationId || "";
		state.page = page;
		if (!background) {
			state.tariffs = [];
			state.restrictions = {};
			state.pages = 0;
			state.total = 0;
			state.catalogError = "";
			state.reserveGrantRequired = false;
		}
		state.loadingCatalog = !background;
		let reserveResult;
		try {
			if (state.reserve && api.getCachedTariffs) {
				reserveResult = await api.getCachedTariffs().then(data => ({ data }), error => ({ error }));
				if (!isCurrent()) return;
			}
			const response = await api.getTariffs(state.organizationId, page);
			if (!isCurrent()) return;
			if (reserveResult?.data?.pending) {
				showCachedCatalog(reserveResult.data, page);
				return;
			}
			if (page > Math.max(1, response.pages)) {
				await loadCatalog(state.organizationId, Math.max(1, response.pages), { background });
				return;
			}
			const restrictions = await Promise.all(response.items.map(async ({ id }) => {
				try {
					const schedule = await api.getSchedule(id);
					if (typeof schedule?.enabled !== "boolean") throw new Error("rates.errors.scheduleMissing");
				return [id, { enabled: schedule.enabled, weekdays: schedule.weekdays, error: "" }];
				} catch (error) {
					return [id, { enabled: null, error: tariffMessage(tariffError(error)) }];
				}
			}));
			if (!isCurrent()) return;
			if (state.reserve || state.organizationError) {
				state.reserve = false;
				void loadOrganizations();
			}
			state.catalogError = "";
			state.reserveGrantRequired = false;
			state.restrictions = Object.fromEntries(restrictions);
			state.tariffs = response.items;
			state.pages = response.pages;
			state.total = response.total;
		} catch (error) {
			if (!isCurrent()) return;
			if ((error instanceof TypeError || error?.centralUnavailable) && api.getCachedTariffs) {
				try {
				const cached = reserveResult ?? { data: await api.getCachedTariffs() };
					if (!isCurrent()) return;
					if (cached.error) throw cached.error;
					showCachedCatalog(cached.data, page);
				} catch (reserveError) {
					if (!isCurrent()) return;
					state.reserve = true;
					state.organizations = [];
					state.reserveGrantRequired = reserveError.message === "grantRequired" && reserveError.status !== 403;
					state.catalogError = state.reserveGrantRequired ? "rates.errors.reserveGrantRequired" : ({
						403: "devices.clubDenied",
						404: "rates.errors.reserveCatalogMissing",
					})[reserveError.status] || "rates.errors.reserveUnavailable";
				}
				return;
			}
			state.catalogError = tariffError(error);
		} finally {
			if (isCurrent()) state.loadingCatalog = false;
		}
	}

	function dispose() {
		disposed = true;
		++catalogRequest;
		++organizationRequest;
	}
	return { state, busy, loadOrganizations, loadCatalog, dispose };
}

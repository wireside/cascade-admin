import { computed, reactive } from "vue";
import { tariffError, tariffMessage } from "@/helpers/tariffMessage";
import { tariffApi } from "@/api/tariffs";

export function createTariffCatalogModel(api = tariffApi) {
	const state = reactive({
		organizations: [], organizationId: "", page: 1, pages: 0, total: 0, tariffs: [], restrictions: {},
		loadingOrganizations: false, loadingCatalog: false, organizationError: tariffMessage(), catalogError: tariffMessage(),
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
			state.organizations = organizations;
		} catch (error) {
			if (!disposed && request === organizationRequest) state.organizationError = tariffError(error);
		} finally {
			if (!disposed && request === organizationRequest) state.loadingOrganizations = false;
		}
	}

	async function loadCatalog(organizationId = state.organizationId, page = state.page) {
		if (disposed) return;
		const request = ++catalogRequest;
		state.organizationId = organizationId || "";
		state.page = page;
		state.tariffs = [];
		state.restrictions = {};
		state.pages = 0;
		state.total = 0;
		state.catalogError = "";
		state.loadingCatalog = true;
		try {
			const response = await api.getTariffs(state.organizationId, page);
			if (disposed || request !== catalogRequest) return;
			if (page > Math.max(1, response.pages)) {
				await loadCatalog(state.organizationId, Math.max(1, response.pages));
				return;
			}
			const restrictions = await Promise.all(response.items.map(async ({ id }) => {
				try {
					const schedule = await api.getSchedule(id);
					if (typeof schedule?.enabled !== "boolean") throw new Error("rates.errors.scheduleMissing");
					return [id, { enabled: schedule.enabled, error: "" }];
				} catch (error) {
					return [id, { enabled: null, error: tariffMessage(tariffError(error)) }];
				}
			}));
			if (disposed || request !== catalogRequest) return;
			state.restrictions = Object.fromEntries(restrictions);
			state.tariffs = response.items;
			state.pages = response.pages;
			state.total = response.total;
		} catch (error) {
			if (!disposed && request === catalogRequest) state.catalogError = tariffError(error);
		} finally {
			if (!disposed && request === catalogRequest) state.loadingCatalog = false;
		}
	}

	function dispose() {
		disposed = true;
		++catalogRequest;
		++organizationRequest;
	}
	return { state, busy, loadOrganizations, loadCatalog, dispose };
}

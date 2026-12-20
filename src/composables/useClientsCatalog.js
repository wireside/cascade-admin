import { reactive } from "vue";
import { getUsersIndex } from "@/client/sdk.gen";

export function useClientsCatalog() {
	const state = reactive({ users: [], total: 0, pages: 0, page: 1, pageSize: 25, loading: false, errorKey: "" });
	let disposed = false;
	let requestId = 0;
	let controller;

	function cancel() {
		requestId++;
		controller?.abort();
		state.loading = false;
	}

	async function load({ page = state.page, pageSize = state.pageSize, search = "", sortBy = "userName", sortDirection = "asc" } = {}) {
		if (disposed) return;
		cancel();
		const currentId = requestId;
		controller = new AbortController();
		state.loading = true;
		state.users = [];
		state.errorKey = "";
		state.page = page;
		state.pageSize = pageSize;
		try {
			const result = await getUsersIndex({
				query: { page, pageSize, search: search.trim() || undefined, sortBy: sortBy || undefined, sortDirection },
				signal: controller.signal, cache: "no-store", throwOnError: false,
			});
			if (disposed || currentId !== requestId) return;
			if (!result.response?.ok) {
				state.errorKey = result.response?.status === 401 ? "clients.errors.unauthorized"
					: result.response?.status === 403 ? "clients.errors.forbidden" : "clients.errors.load";
				return;
			}
			const data = result.data;
			if (!Array.isArray(data?.items) || !Number.isInteger(data.total) || data.total < 0 ||
				!Number.isInteger(data.pages) || data.pages < 0 || !Number.isInteger(data.page) || data.page < 1 ||
				!Number.isInteger(data.pageSize) || data.pageSize < 1 || data.items.length > data.pageSize ||
				data.pages !== Math.ceil(data.total / data.pageSize) || data.page > Math.max(1, data.pages)) {
				state.errorKey = "clients.errors.load";
				return;
			}
			Object.assign(state, { users: data.items, total: data.total, pages: data.pages, page: data.page, pageSize: data.pageSize });
		} catch {
			if (!disposed && currentId === requestId) state.errorKey = "clients.errors.load";
		} finally {
			if (!disposed && currentId === requestId) state.loading = false;
		}
	}

	function dispose() {
		disposed = true;
		cancel();
	}

	return { state, load, cancel, dispose };
}

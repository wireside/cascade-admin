import { reactive } from "vue";
import { softwareApi, softwareActionError, softwareError } from "@/api/software";

export function createSoftwareCatalogModel(api = softwareApi, category = null) {
	const state = reactive({ items: [], organizations: [], organizationId: "", category, page: 1, pageSize: 25, pages: 0, total: 0,
		loading: false, loadingMore: false, loadMoreError: "", loadingOrganizations: false, error: "", organizationsError: "",
		deleteTargets: [], get deleteTarget() { return this.deleteTargets[0] ?? null; },
		deleting: false, deleteError: "", notice: "" });
	let request = 0, disposed = false;

	async function load(organizationId = state.organizationId, page = state.page, pageSize = state.pageSize) {
		const current = ++request;
		Object.assign(state, { organizationId: organizationId || "", page, pageSize, loading: true, loadingMore: false, loadMoreError: "", error: "", items: [] });
		try {
			const result = await api.getCatalog(state.organizationId, page, pageSize, state.category);
			if (disposed || current !== request) return;
			if (page > Math.max(1, result.pages)) return await load(state.organizationId, Math.max(1, result.pages));
			Object.assign(state, { items: result.items, total: result.total, pages: result.pages, page: result.page });
		} catch (error) {
			if (!disposed && current === request) state.error = softwareError(error);
		} finally {
			if (!disposed && current === request) state.loading = false;
		}
	}
	async function loadMore() {
		if (disposed || state.loading || state.loadingMore || state.deleting || state.error || state.page >= state.pages) return;
		const current = request;
		state.loadingMore = true;
		state.loadMoreError = "";
		try {
			const result = await api.getCatalog(state.organizationId, state.page + 1, state.pageSize, state.category);
			if (disposed || current !== request) return;
			const ids = new Set(state.items.map(item => item.id));
			Object.assign(state, { items: [...state.items, ...result.items.filter(item => !ids.has(item.id))],
				total: result.total, pages: result.pages, page: result.page });
		} catch (error) { if (!disposed && current === request) state.loadMoreError = softwareError(error); }
		finally { if (!disposed && current === request) state.loadingMore = false; }
	}
	function changeCategory(category) {
		if (state.deleting || ![null, 0, 1, 2, 3].includes(category)) return;
		state.category = category;
		return load(state.organizationId, 1);
	}

	async function loadOrganizations() {
		state.loadingOrganizations = true;
		state.organizationsError = "";
		try { const items = await api.getOrganizations(); if (!disposed) state.organizations = items; }
		catch (error) { if (!disposed) state.organizationsError = softwareError(error); }
		finally { if (!disposed) state.loadingOrganizations = false; }
	}
	function askDelete(selection) {
		if (state.deleting) return;
		const items = Array.isArray(selection) ? selection : [selection];
		state.deleteTargets = [...new Map(items.map(item => [item.id, item])).values()];
		state.deleteError = "";
		state.notice = "";
	}
	function cancelDelete() {
		if (!state.deleting) state.deleteTargets = [];
	}
	async function remove(removeBatch) {
		if (disposed || state.deleting || !state.deleteTarget) return [];
		state.deleting = true;
		state.deleteError = "";
		const removed = [], failed = [];
		try {
			if (removeBatch) {
				const ids = state.deleteTargets.map(item => item.id);
				try {
					await removeBatch(ids);
					removed.push(...ids);
				} catch (error) {
					failed.push(...state.deleteTargets);
					if (!disposed) state.deleteError = softwareActionError(error);
				}
			} else {
				for (const item of state.deleteTargets) {
					try {
						await api.remove(item.id);
						removed.push(item.id);
					} catch (error) {
						failed.push(item);
						if (!disposed) state.deleteError ||= softwareActionError(error);
					}
				}
			}
			if (!disposed) {
				state.deleteTargets = failed;
				if (!failed.length) state.notice = "software.deleted";
				if (removed.length) await load(state.organizationId, 1);
			}
			return removed;
		} finally { if (!disposed) state.deleting = false; }
	}
	function dispose() { disposed = true; ++request; }
	return { state, load, loadMore, changeCategory, loadOrganizations, askDelete, cancelDelete, remove, dispose };
}

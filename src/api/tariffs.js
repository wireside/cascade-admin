import {
	getOrganizationIndex, getTariffIndex, getTariffSchedule, postTariffSchedule,
	getClusterIndex, getLocationIndex, getZoneIndex, getDeviceIndex,
	postTariffCreate, postTariffUpdate, deleteTariffDelete,
} from "@/client/sdk.gen";
import { adminApi } from "./offlineAdmin";

async function readResponse(promise, allowReserve = false) {
	const result = await promise;
	if (!result.response) throw new TypeError("Failed to reach Central");
	if (!result.response.ok) {
		if (allowReserve && [502, 503, 504].includes(result.response.status)) throw Object.assign(new Error("rates.errors.http"),
			{ parameters: { status: result.response.status }, centralUnavailable: true });
		if (result.response.status === 404) {
			throw new Error("rates.errors.notFound");
		}
		const errors = Object.values(result.error?.errors || {}).flat();
		if (errors.length) throw Object.assign(new Error("rates.errors.request"), { messages: errors });
		const message = result.error?.message || (typeof result.error === "string" && result.error);
		throw message ? new Error(message)
			: Object.assign(new Error("rates.errors.http"), { parameters: { status: result.response.status } });
	}
	return result.data;
}

async function allPages(endpoint, query) {
	const items = [];
	let page = 1;
	let response;
	do {
		response = await readResponse(endpoint({ query: { ...query, page: page++, pageSize: 100 }, throwOnError: false }));
		items.push(...response.items);
	} while (page <= response.pages);
	return items;
}

export const tariffApi = {
	getCachedTariffs: adminApi.configured ? adminApi.tariffs : undefined,
	updateCachedTariff: adminApi.updateTariff,
	async getTariff(id) {
		let page = 1;
		let response;
		do {
			response = await readResponse(getTariffIndex({ query: { page: page++, pageSize: 100 }, cache: "no-store", throwOnError: false }));
			const tariff = response.items.find((item) => item.id === id);
			if (tariff) return tariff;
		} while (page <= response.pages);
		throw new Error("rates.errors.notFound");
	},
	getOrganizations: (page) => readResponse(getOrganizationIndex({ query: { page, pageSize: 100 }, throwOnError: false })),
	getTariffs: (organizationId, page) => readResponse(getTariffIndex({
		query: { organizationId: organizationId || undefined, page, pageSize: 20 }, cache: "no-store",
		signal: AbortSignal.timeout(4000), throwOnError: false,
	}), true),
	getSchedule: (id) => readResponse(getTariffSchedule({ query: { id }, cache: "no-store", throwOnError: false })),
	saveSchedule: (id, body) => readResponse(postTariffSchedule({ query: { id }, body, throwOnError: false })),
	createTariff: (body) => readResponse(postTariffCreate({ body, throwOnError: false })),
	updateTariff: (id, body) => readResponse(postTariffUpdate({ query: { id }, body, throwOnError: false })),
	deleteTariff: (id) => readResponse(deleteTariffDelete({ query: { id }, throwOnError: false })),
	async getScope(organizationId) {
		const clusters = await allPages(getClusterIndex, { organizationId });
		const locations = (await Promise.all(clusters.map((cluster) => allPages(getLocationIndex, { clusterId: cluster.id })))).flat();
		const [zones, devices] = await Promise.all([
			Promise.all(locations.map((location) => allPages(getZoneIndex, { locationId: location.id }))),
			Promise.all(locations.map((location) => allPages(getDeviceIndex, { locationId: location.id }))),
		]);
		return { clusters, locations, zones: zones.flat(), devices: devices.flat() };
	},
};

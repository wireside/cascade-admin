import {
	deleteDeviceDelete, getClientIndex, getClusterIndex, getDeviceIndex, getDeviceNetwork, getLocationIndex,
	getOrganizationIndex, getZoneIndex, postClientRegister, postDeviceMove, postDeviceRename, postZoneCreate, postZoneRename,
} from "@/client/sdk.gen";
import { centralUnavailable } from "@/api/centralAuth";

async function read(endpoint, options) {
	const { data, response } = await endpoint({ ...options, cache: "no-store", throwOnError: false, signal: options.signal ?? AbortSignal.timeout(4000) });
	if (centralUnavailable(response)) throw new Error("centralUnavailable");
	if (!response.ok) throw Object.assign(new Error("Central request failed"), { status: response.status });
	return data;
}

export async function allPages(endpoint, query = {}) {
	const items = [];
	for (let page = 1; ; page++) {
		const data = await read(endpoint, { query: { ...query, page, pageSize: 100 } });
		if (!Array.isArray(data?.items) || !Number.isInteger(data.pages) || data.pages < 0) throw new Error("Central вернул некорректный список");
		items.push(...data.items);
		if (page >= data.pages) return items;
	}
}

export const devicesApi = {
	async locations() {
		const organizations = await allPages(getOrganizationIndex);
		const clubs = await Promise.all(organizations.map(async organization => {
			const clusters = await allPages(getClusterIndex, { organizationId: organization.id });
			return Promise.all(clusters.map(async cluster => {
				const locations = await allPages(getLocationIndex, { clusterId: cluster.id });
				return locations.map(location => ({
					...location, organizationId: organization.id, title: [organization.name, cluster.name, location.name].join(" / "),
				}));
			}));
		}));
		return clubs.flat(2);
	},
	zones: locationId => allPages(getZoneIndex, { locationId }),
	devices: locationId => allPages(getDeviceIndex, { locationId }),
	connections: () => read(getClientIndex, {}),
	details: (id, signal) => read(getDeviceNetwork, { query: { id }, signal }),
	createGroup: (locationId, name) => postZoneCreate({ body: { locationId, name } }),
	renameGroup: (zoneId, name) => postZoneRename({ body: { zoneId, name } }),
	registerDevice: query => postClientRegister({ query }),
	moveDevice: (id, body) => postDeviceMove({ query: { id }, body }),
	renameDevice: (id, name) => postDeviceRename({ query: { id }, body: { name } }),
	removeDevice: id => deleteDeviceDelete({ query: { id } }),
};

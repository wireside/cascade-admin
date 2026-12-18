import {
	getSoftwareIndex, postSoftwareCreate, postSoftwareUpdate, deleteSoftwareDelete, postSoftwareDeletePrograms, getSoftwareLookupSteam,
	getSoftwareGroupIndex, postSoftwareGroupCreate, postSoftwareGroupUpdate, postSoftwareGroupMoveGames, postSoftwareGroupMovePrograms,
	getOrganizationIndex, getClusterIndex, getLocationIndex, getZoneIndex, getDeviceIndex,
} from "@/client/sdk.gen";

async function readResponse(promise) {
	const result = await promise;
	if (!result.response) throw new TypeError("Failed to reach Central");
	if (!result.response.ok) {
		if (result.response.status === 409) throw new Error("software.gameGroups.duplicate");
		const key = { 400: "invalidRequest", 401: "unauthorized", 403: "forbidden", 404: "notFound" }[result.response.status] || "request";
		throw new Error(`software.errors.${key}`);
	}
	return result.data;
}

function readPage(data) {
	if (!Array.isArray(data?.items) || !Number.isInteger(data.pages) || data.pages < 0
		|| !Number.isInteger(data.total) || data.total < 0 || !Number.isInteger(data.page) || data.page < 1) {
		throw new Error("software.errors.request");
	}
	return data;
}

async function pageOf(endpoint, query) {
	return readPage(await readResponse(endpoint({ query, cache: "no-store", throwOnError: false })));
}

async function allPages(endpoint, query = {}) {
	const items = [];
	let page = 1, response;
	do {
		response = await pageOf(endpoint, { ...query, page: page++, pageSize: 100 });
		items.push(...response.items);
	} while (page <= response.pages);
	return items;
}

export const softwareApi = {
	getCatalog: (organizationId, page, pageSize = 25, category = null) => pageOf(getSoftwareIndex,
		{ organizationId: organizationId || undefined, page, pageSize, category: category ?? undefined }),
	async getSoftware(id) {
		let page = 1, response;
		do {
			response = await pageOf(getSoftwareIndex, { page: page++, pageSize: 100 });
			const software = response.items.find(item => item.id === id);
			if (software) return software;
		} while (page <= response.pages);
		throw new Error("software.errors.notFound");
	},
	getOrganizations: () => allPages(getOrganizationIndex),
	getGroups: category => readResponse(getSoftwareGroupIndex({ query: { category }, cache: "no-store", throwOnError: false })),
	saveGroup: (name, id, category) => readResponse(id
		? postSoftwareGroupUpdate({ query: { id }, body: { name, category }, throwOnError: false })
		: postSoftwareGroupCreate({ body: { name, category }, throwOnError: false })),
	moveGames: (softwareIds, groupId) => readResponse(postSoftwareGroupMoveGames({ body: { softwareIds, groupId }, throwOnError: false })),
	movePrograms: (softwareIds, groupId) => readResponse(postSoftwareGroupMovePrograms({ body: { softwareIds, groupId }, throwOnError: false })),
	async getScope(organizationId) {
		const clusters = await allPages(getClusterIndex, { organizationId });
		const locations = (await Promise.all(clusters.map(cluster => allPages(getLocationIndex, { clusterId: cluster.id })))).flat();
		const [zones, devices] = await Promise.all([
			Promise.all(locations.map(location => allPages(getZoneIndex, { locationId: location.id }))),
			Promise.all(locations.map(location => allPages(getDeviceIndex, { locationId: location.id }))),
		]);
		return { clusters, locations, zones: zones.flat(), devices: devices.flat() };
	},
	create: body => readResponse(postSoftwareCreate({ body, throwOnError: false })),
	update: (id, body) => readResponse(postSoftwareUpdate({ query: { id }, body, throwOnError: false })),
	remove: id => readResponse(deleteSoftwareDelete({ query: { id }, throwOnError: false })),
	removePrograms: softwareIds => readResponse(postSoftwareDeletePrograms({ body: { softwareIds }, throwOnError: false })),
	lookupSteam: (value, signal) => readResponse(getSoftwareLookupSteam({ query: { value }, signal, throwOnError: false })),
};

export function softwareError(error) {
	if (error instanceof TypeError) return "software.errors.network";
	return /^software\.(?:errors|gameGroups)\.[a-zA-Z]+$/.test(error?.message) ? error.message : "software.errors.request";
}

export function showSoftwareError(key) {
	return Boolean(key && key !== "software.errors.network");
}

export function softwareActionError(error) {
	return error instanceof TypeError ? "software.errors.request" : softwareError(error);
}

import { getClubMapIndex, putClubMapSave } from "@/client/sdk.gen";
import { adminApi } from "@/api/offlineAdmin";
import { DEFAULT_CLUB_GRID_SIZE, GRID_ELEMENT_TYPE } from "@/store/clubLayout";
import { DEVICE_TYPE } from "@/store/devices";

const isDevice = element => element.type === GRID_ELEMENT_TYPE.DEVICE || element.type === GRID_ELEMENT_TYPE.CONSOLE;

function parsePlan(plan) {
	const { gridSize, elements } = plan ?? {};
	if (![gridSize?.width, gridSize?.height].every(size => Number.isInteger(size) && size >= 1 && size <= 256) || !Array.isArray(elements)) {
		throw new Error("planLoad");
	}
	return plan;
}

export function reconcileClubMap(plan, devices, resetPositions = false) {
	const { gridSize, elements: previous } = plan ?? { gridSize: DEFAULT_CLUB_GRID_SIZE, elements: [] };
	const { width, height } = gridSize;
	const ids = new Set(devices.map(device => String(device.id)));
	const elements = previous.filter(element => !isDevice(element) || !resetPositions && ids.has(element.deviceId));
	const placed = new Set(elements.filter(isDevice).map(element => element.deviceId));
	const occupied = new Set(elements.map(({ x, y }) => y * width + x));
	let cell = 0;
	for (const device of devices) {
		const deviceId = String(device.id);
		if (placed.has(deviceId)) continue;
		while (occupied.has(cell)) cell++;
		if (cell >= width * 256 || elements.length >= 4096) throw new Error("planCapacity");
		elements.push({ id: `layout-device-${deviceId}`, type: device.type === DEVICE_TYPE.CONSOLE ? "console" : "device",
			deviceId, x: cell % width, y: Math.floor(cell / width) });
		placed.add(deviceId);
		cell++;
	}
	return { gridSize: { width, height: Math.max(height, Math.ceil(cell / width)) }, elements };
}

export async function loadClubMap(locationId, reserve, pending, signal) {
	if (reserve || pending || adminApi.location() === locationId) {
		const cached = await adminApi.mapState(locationId, signal).catch(error => {
			if (reserve || pending || signal?.aborted) throw error;
			return null;
		});
		if (reserve || cached?.clubMapPending) return {
			plan: cached?.clubMapJson ? parsePlan(JSON.parse(cached.clubMapJson)) : null,
			pending: Boolean(cached?.clubMapPending),
		};
	}
	const { data, response } = await getClubMapIndex({ query: { locationId }, signal, cache: "no-store", throwOnError: false });
	if (response?.status === 204) return { plan: null, pending: false };
	if (!response?.ok) throw new Error("planLoad");
	return { plan: parsePlan(data), pending: false };
}

export async function saveClubMap(locationId, plan, reserve) {
	if (reserve) {
		const data = await adminApi.saveMap(locationId, plan);
		return { plan: parsePlan(JSON.parse(data.clubMapJson)), pending: true };
	}
	const { response } = await putClubMapSave({ query: { locationId }, body: plan, throwOnError: false, signal: AbortSignal.timeout(8000) });
	if (!response?.ok) throw new Error("planSave");
	return { plan, pending: false };
}

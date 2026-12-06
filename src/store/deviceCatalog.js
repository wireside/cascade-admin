import { computed, ref } from "vue";
import { defineStore } from "pinia";
import { devicesApi } from "@/api/devices";
import { isSessionCompleted, sessionEndsAt } from "@/api/deviceOperations";
import { groupColors, UNGROUPED_COLOR, UNGROUPED_ID } from "@/store/devices";

const gib = 1024 ** 3;
const capacity = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 1 });
const describeModules = modules => modules?.map(({ name, bytes }) =>
	[name, Number.isFinite(bytes) ? capacity.format(bytes / gib) + " ГБ" : ""].filter(Boolean).join(" · ")).filter(Boolean).join("\n");
const operationError = error => ({
	401: "Войдите в аккаунт, чтобы открыть устройства.",
	403: "Нет доступа к устройствам клуба.",
	404: "Объект не найден. Обновите список устройств.",
	409: "Изменение конфликтует с текущими данными. Обновите список устройств.",
})[error?.status ?? error?.statusCode] || "Не удалось выполнить запрос к Central.";

export const useDeviceCatalogStore = defineStore("deviceCatalog", () => {
	const locations = ref([]), locationId = ref(""), zones = ref([]), records = ref([]), connections = ref(null);
	const loading = ref(false), saving = ref(false), error = ref("");
	let catalogRequest = 0, connectionRequest = 0;
	const unregisteredClients = computed(() => (connections.value ?? [])
		.filter(client => client.locationId === locationId.value && !client.device && client.fingerprint
			&& !records.value.some(device => device.fingerprint === client.fingerprint)));
	const devices = computed(() => {
		const clients = connections.value ?? [];
		const byId = new Map(clients.filter(item => item.device?.id).map(item => [item.device.id, item]));
		const byFingerprint = new Map(clients.filter(item => item.fingerprint).map(item => [item.fingerprint, item]));
		return records.value.map(device => {
			const client = byId.get(device.id) ?? byFingerprint.get(device.fingerprint);
			const completedTimerEndsAtUtc = client?.completedTimerEndsAtUtc;
			const end = sessionEndsAt(device.session);
			const session = device.session && { ...device.session, endAt: Number.isFinite(end) && Math.abs(end) <= 8.64e15 ? new Date(end).toISOString() : null };
			return {
				...device, session, completedTimerEndsAtUtc, sessionCompleted: isSessionCompleted(session, completedTimerEndsAtUtc),
				online: connections.value === null ? null : Boolean(client),
				app: device.activeApplication?.trim() || (device.clientServiceVersion ? "Cascade [v." + device.clientServiceVersion + "]" : ""),
			};
		});
	});
	const bootcamps = computed(() => {
		const groups = zones.value.map((zone, index) => ({
			id: zone.id, title: zone.name, color: groupColors[index % groupColors.length].tone, devices: [],
		}));
		const byId = new Map(groups.map(group => [group.id, group]));
		const ungrouped = { id: UNGROUPED_ID, title: "Без группы", color: UNGROUPED_COLOR, devices: [] };
		for (const device of devices.value) (byId.get(device.zoneId) ?? ungrouped).devices.push(device);
		if (ungrouped.devices.length) groups.push(ungrouped);
		return groups;
	});
	const getDeviceById = id => devices.value.find(device => device.id === id);
	function setDeviceSession(id, session) {
		const record = records.value.find(device => device.id === id);
		if (record) record.session = session;
	}
	function validateGroupTitle(title, excludedId) {
		const name = title.trim();
		if (!name) return "Введите название группы";
		if (name.length > 32) return "Максимум 32 символа";
		return name.toLowerCase() === "без группы" || zones.value.some(zone => zone.id !== excludedId && zone.name.toLowerCase() === name.toLowerCase())
			? "Такая группа уже есть" : "";
	}

	async function initialize() {
		const request = ++catalogRequest;
		loading.value = true;
		error.value = "";
		try {
			const clubs = await devicesApi.locations();
			if (request !== catalogRequest) return;
			locations.value = clubs;
			await loadLocation(clubs.find(club => club.id === locationId.value)?.id ?? clubs[0]?.id ?? "");
		} catch (failure) {
			if (request === catalogRequest) error.value = operationError(failure);
		} finally {
			if (request === catalogRequest) loading.value = false;
		}
	}

	async function loadLocation(id = locationId.value) {
		const request = ++catalogRequest;
		if (locationId.value !== id) {
			records.value = [];
			zones.value = [];
			connections.value = null;
		}
		locationId.value = id;
		error.value = "";
		loading.value = Boolean(id);
		if (!id) return;
		try {
			const [groups, entries] = await Promise.all([devicesApi.zones(id), devicesApi.devices(id)]);
			if (request !== catalogRequest) return;
			zones.value = groups;
			records.value = entries;
			await refreshConnections();
		} catch (failure) {
			if (request === catalogRequest) error.value = operationError(failure);
		} finally {
			if (request === catalogRequest) loading.value = false;
		}
	}

	async function refreshConnections() {
		const request = ++connectionRequest;
		try {
			const clients = await devicesApi.connections();
			if (request === connectionRequest) connections.value = Array.isArray(clients) ? clients : null;
		} catch {
			if (request === connectionRequest) connections.value = null;
		}
	}

	async function loadDetails(id, signal) {
		const record = records.value.find(device => device.id === id);
		if (!record) return;
		const details = await devicesApi.details(id, signal);
		if (!details || signal?.aborted || !records.value.includes(record)) return;
		const { hardware, mac, ip, activeApplication, clientServiceVersion } = details;
		Object.assign(record, {
			activeApplication: activeApplication ?? record.activeApplication,
			clientServiceVersion: clientServiceVersion ?? record.clientServiceVersion,
			processor: hardware?.processor,
			memory: describeModules(hardware?.rams),
			gpu: describeModules(hardware?.gpus),
			disks: hardware?.disks?.map(({ name, totalBytes, freeBytes }) => ({ name, capacityGb: totalBytes / gib, freeGb: freeBytes / gib })),
			network: { ip, mac: /^[\da-f]{12}$/i.test(mac) ? mac.toUpperCase().match(/../g).join(":") : mac },
		});
	}

	async function save(operation) {
		if (saving.value || loading.value || !locationId.value) return false;
		saving.value = true;
		error.value = "";
		try {
			await operation();
			await loadLocation();
			return true;
		} catch (failure) {
			error.value = operationError(failure);
			return false;
		} finally {
			saving.value = false;
		}
	}

	return {
		locations, locationId, zones, devices, bootcamps, loading, saving, error, unregisteredClients,
		initialize, loadLocation, refreshConnections, loadDetails, getDeviceById, setDeviceSession, validateGroupTitle,
		createGroup: name => save(() => devicesApi.createGroup(locationId.value, name.trim())),
		renameGroup: (id, name) => save(() => devicesApi.renameGroup(id, name.trim())),
		registerDevice: (fingerprint, name, zoneId) => save(() => devicesApi.registerDevice({
			fingerprint, locationId: locationId.value, name: name.trim() || undefined, zoneId: zoneId || undefined,
		})),
		moveDevice: (id, targetId, zoneId) => save(() => {
			const location = locations.value.find(club => club.id === targetId);
			if (!location) throw new Error("Unknown club");
			return devicesApi.moveDevice(id, { organizationId: location.organizationId, locationId: targetId, zoneId });
		}),
		renameDevice: (id, name) => save(() => devicesApi.renameDevice(id, name.trim())),
		removeDevice: id => save(() => devicesApi.removeDevice(id)),
	};
});

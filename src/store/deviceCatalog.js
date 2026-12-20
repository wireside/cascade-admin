import { computed, ref } from "vue";
import { defineStore } from "pinia";
import { useStorage } from "@vueuse/core";
import { devicesApi } from "@/api/devices";
import { deviceOperations, durationFromMinutes, isSessionCompleted, sessionEndsAt } from "@/api/deviceOperations";
import { adminApi } from "@/api/offlineAdmin";
import { groupColors, UNGROUPED_COLOR, UNGROUPED_ID } from "@/store/devices";

const gib = 1024 ** 3;
const capacity = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 1 });
const bookingTimePattern = /^([01]\d|2[0-3]):[0-5]\d$/;
const describeModules = modules => modules?.map(({ name, bytes }) =>
	[name, Number.isFinite(bytes) ? capacity.format(bytes / gib) + " ГБ" : ""].filter(Boolean).join(" · ")).filter(Boolean).join("\n");
const operationError = error => ({
	"OfflineSession.OperatorDenied": "devices.clubDenied",
	grantRequired: "devices.grantRequired",
	conflict: "devices.conflict",
	adminUnavailable: "devices.adminUnavailable",
})[error?.message] || ({
	401: "devices.unauthorized",
	403: "devices.clubDenied",
	404: "devices.notFound",
	409: "devices.dataConflict",
})[error?.status ?? error?.statusCode] || "devices.requestFailed";

export const useDeviceCatalogStore = defineStore("deviceCatalog", () => {
	const locations = ref([]), locationId = ref(""), zones = ref([]), records = ref([]), connections = ref(null);
	const lastOrganizationId = ref("");
	const selectedOrganizationId = computed(() => locations.value.find(club => club.id === locationId.value)?.organizationId || lastOrganizationId.value);
	const localBookings = ref(new Map());
	const localGroupColors = useStorage("cascade:device-group-colors", {}, undefined, { flush: "sync", writeDefaults: false });
	let bookingStorageKey;
	const loading = ref(false), saving = ref(false), error = ref("");
	const mode = ref(null);
	const adminReachable = ref(false);
	const connectionMode = computed(() => mode.value === "offline" && adminReachable.value ? "fallback" : mode.value);
	const centralLoginRequired = ref(false);
	const usingAdmin = computed(() => mode.value === "fallback");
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
				nextBookingTime: localBookings.value.get(device.id) ?? device.nextBookingTime,
				online: connections.value === null ? null : Boolean(client),
				app: device.activeApplication?.trim() || (device.clientServiceVersion ? "Cascade [v." + device.clientServiceVersion + "]" : ""),
			};
		});
	});
	const bootcamps = computed(() => {
		const groups = zones.value.map((zone, index) => ({
			id: zone.id, title: zone.name, color: localGroupColors.value?.[zone.id] ?? groupColors[index % groupColors.length].tone, devices: [],
		}));
		const byId = new Map(groups.map(group => [group.id, group]));
		const ungrouped = { id: UNGROUPED_ID, title: "Без группы", color: UNGROUPED_COLOR, devices: [] };
		for (const device of devices.value) (byId.get(device.zoneId) ?? ungrouped).devices.push(device);
		if (ungrouped.devices.length) groups.push(ungrouped);
		return groups;
	});
	const getDeviceById = id => devices.value.find(device => device.id === id);

	function setGroupColor(id, tone) {
		if (!zones.value.some(zone => zone.id === id) || !groupColors.some(color => color.tone === tone)) return;
		localGroupColors.value = { ...localGroupColors.value, [id]: tone };
	}

	function loadLocalBookings(userId) {
		bookingStorageKey = `cascade:device-bookings:${userId ?? "guest"}`;
		localBookings.value = new Map();
		try {
			const stored = JSON.parse(globalThis.localStorage.getItem(bookingStorageKey) ?? "{}");
			localBookings.value = new Map(Object.entries(stored).filter(([, time]) => typeof time === "string" && bookingTimePattern.test(time)));
		} catch {
			return;
		}
	}

	function setLocalBooking(id, time) {
		if (!records.value.some(device => device.id === id)) return false;
		if (time !== "" && !bookingTimePattern.test(time)) return false;
		const updated = new Map(localBookings.value);
		if (time === "") updated.delete(id);
		else updated.set(id, time);
		try {
			globalThis.localStorage.setItem(bookingStorageKey, JSON.stringify(Object.fromEntries(updated)));
			localBookings.value = updated;
			return true;
		} catch {
			error.value = "devices.bookingSaveFailed";
			return false;
		}
	}
	function setDeviceSession(id, session) {
		const record = records.value.find(device => device.id === id);
		if (record) record.session = session;
	}
	function validateGroupTitle(title, excludedId) {
		const name = title.trim();
		if (!name) return "devices.groupRequired";
		if (name.length > 32) return "devices.groupTooLong";
		return name.toLowerCase() === "без группы" || zones.value.some(zone => zone.id !== excludedId && zone.name.toLowerCase() === name.toLowerCase())
			? "devices.groupDuplicate" : "";
	}

	async function initialize() {
		const request = ++catalogRequest;
		loading.value = true;
		error.value = "";
		try {
			if (adminApi.offlineUser()) {
				await loadAdmin(request);
				return;
			}
			const clubs = await devicesApi.locations();
			if (request !== catalogRequest) return;
			locations.value = clubs;
			if (!clubs.length) mode.value = "primary";
			await loadLocation(clubs.find(club => club.id === locationId.value)?.id ?? clubs[0]?.id ?? "");
		} catch (failure) {
			if (request !== catalogRequest) return;
			if (failure.message === "centralUnavailable") await loadAdmin(request);
			else error.value = operationError(failure);
		} finally {
			if (request === catalogRequest) loading.value = false;
		}
	}

	async function loadLocation(id = locationId.value) {
		const request = ++catalogRequest;
		error.value = "";
		loading.value = Boolean(id);
		if (usingAdmin.value) {
			try { await loadAdmin(request, id); }
			finally { if (request === catalogRequest) loading.value = false; }
			return;
		}
		if (locationId.value !== id) {
			records.value = [];
			zones.value = [];
			connections.value = null;
		}
		locationId.value = id;
		if (!id) return;
		try {
			const [groups, entries] = await Promise.all([devicesApi.zones(id), devicesApi.devices(id)]);
			if (request !== catalogRequest) return;
			zones.value = groups;
			records.value = entries;
			mode.value = "primary";
			await refreshConnections();
			if (request === catalogRequest && mode.value === "primary") void adminApi.prepare(id, connections.value ?? []);
		} catch (failure) {
			if (request !== catalogRequest) return;
			if (failure.message === "centralUnavailable") await loadAdmin(request);
			else error.value = operationError(failure);
		} finally {
			if (request === catalogRequest) loading.value = false;
		}
	}

	async function loadAdmin(request, id) {
		try {
			const catalog = await adminApi.catalog(id);
			if (request !== catalogRequest) return;
			error.value = "";
			adminReachable.value = true;
			mode.value = "fallback";
			locationId.value = catalog.location.id;
			locations.value = [catalog.location, ...catalog.locations.filter(club => club.id !== catalog.location.id)];
			zones.value = catalog.zones;
			records.value = catalog.devices;
			connections.value = catalog.connections;
		} catch (failure) {
			if (request !== catalogRequest) return;
			if (id && id !== locationId.value && adminApi.location() === locationId.value && usingAdmin.value) {
				error.value = operationError(failure);
				return;
			}
			const reachable = await adminApi.isReachable();
			if (request !== catalogRequest) return;
			adminReachable.value = reachable;
			mode.value = "offline";
			error.value = failure.message === "OfflineSession.OperatorDenied" ? operationError(failure) : "";
			zones.value = [];
			records.value = [];
			connections.value = null;
		}
	}

	async function refreshConnections() {
		const request = ++connectionRequest;
		const catalog = catalogRequest, id = locationId.value, source = mode.value;
		const isCurrent = () => request === connectionRequest && catalog === catalogRequest && mode.value === source && id === locationId.value;
		try {
			const clients = usingAdmin.value ? await adminApi.connections(id) : await devicesApi.connections();
			if (isCurrent()) connections.value = Array.isArray(clients) ? clients : null;
		} catch {
			if (isCurrent()) connections.value = null;
		}
	}

	async function refreshAvailability() {
		if (loading.value || saving.value) return;
		const request = catalogRequest;
		let clients;
		try { clients = await devicesApi.connections(); }
		catch (failure) {
			if (request !== catalogRequest || loading.value || saving.value) return;
			if (failure.message !== "centralUnavailable") return;
			centralLoginRequired.value = false;
			if (usingAdmin.value) {
				try {
					const current = await adminApi.connections(locationId.value);
					if (request === catalogRequest && !saving.value) connections.value = current;
					return;
				} catch {
					if (request !== catalogRequest || saving.value) return;
				}
			}
			await loadAdmin(request);
			return;
		}
		if (request !== catalogRequest || loading.value || saving.value) return;
		if (adminApi.offlineUser()) {
			centralLoginRequired.value = true;
			if (!usingAdmin.value) await loadAdmin(request);
			return;
		}
		centralLoginRequired.value = false;
		if (mode.value !== "primary") {
			zones.value = [];
			records.value = [];
			connections.value = null;
			mode.value = "primary";
			await initialize();
		} else {
			connections.value = clients;
			void adminApi.prepare(locationId.value, Array.isArray(clients) ? clients : []);
		}
	}

	async function loadDetails(id, signal) {
		const record = records.value.find(device => device.id === id);
		if (!record) return;
		const details = usingAdmin.value ? await adminApi.details(locationId.value, id, signal) : await devicesApi.details(id, signal);
		if (!details || signal?.aborted || !records.value.includes(record)) return;
		const { hardware, mac, ip, activeApplication, clientServiceVersion } = details;
		Object.assign(record, {
			activeApplication: activeApplication ?? record.activeApplication,
			clientServiceVersion: clientServiceVersion ?? record.clientServiceVersion,
			processor: hardware?.processor,
			memory: describeModules(hardware?.rams),
			rams: hardware?.rams,
			gpu: describeModules(hardware?.gpus),
			gpus: hardware?.gpus,
			disks: hardware?.disks?.map(({ name, totalBytes, freeBytes }) => ({ name, capacityGb: totalBytes / gib, freeGb: freeBytes / gib })),
			network: { ip, mac: /^[\da-f]{12}$/i.test(mac) ? mac.toUpperCase().match(/../g).join(":") : mac },
		});
	}

	async function save(operation, offlineOperation) {
		if (saving.value || loading.value || !locationId.value || centralLoginRequired.value || mode.value === "offline" || usingAdmin.value && !offlineOperation) return false;
		saving.value = true;
		error.value = "";
		try {
			await (usingAdmin.value ? offlineOperation() : operation());
			await loadLocation();
			return true;
		} catch (failure) {
			error.value = operationError(failure);
			return false;
		} finally {
			saving.value = false;
		}
	}

	async function changeSession(device, action, id, minutes) {
		if (centralLoginRequired.value || mode.value === "offline") throw new Error("offlineUnavailable");
		if (!usingAdmin.value) return deviceOperations.changeSession(action, device.id, id, minutes);
		const duration = action === "start" ? durationFromMinutes(minutes) : undefined;
		if (action === "start" && Number(minutes) > 50_339) throw new Error("offlineDuration");
		return adminApi.session(device, { action, sessionId: id ?? null, duration });
	}

	function reset() {
		lastOrganizationId.value = selectedOrganizationId.value;
		localBookings.value.clear();
		++catalogRequest;
		++connectionRequest;
		locations.value = [];
		locationId.value = "";
		zones.value = [];
		records.value = [];
		connections.value = null;
		mode.value = null;
		adminReachable.value = false;
		centralLoginRequired.value = false;
		error.value = "";
		loading.value = saving.value = false;
	}

	return {
		locations, locationId, selectedOrganizationId, zones, devices, bootcamps, loading, saving, error, unregisteredClients, mode, usingAdmin, centralLoginRequired,
		connectionMode,
		initialize, loadLocation, refreshConnections, refreshAvailability, loadDetails, getDeviceById, setDeviceSession, loadLocalBookings, setLocalBooking, validateGroupTitle, reset,
		readSession: device => usingAdmin.value ? adminApi.session(device) : deviceOperations.session(device.id),
		changeSession,
		setGroupColor,
		createGroup: name => save(() => devicesApi.createGroup(locationId.value, name.trim())),
		renameGroup: (id, name) => save(() => devicesApi.renameGroup(id, name.trim())),
		registerDevice: (fingerprint, name, zoneId) => save(() => devicesApi.registerDevice({
			fingerprint, locationId: locationId.value, name: name.trim() || undefined, zoneId: zoneId || undefined,
		})),
		moveDevice: (id, targetId, zoneId) => save(() => {
			const location = locations.value.find(club => club.id === targetId);
			if (!location) throw new Error("Unknown club");
			return devicesApi.moveDevice(id, { organizationId: location.organizationId, locationId: targetId, zoneId });
		}, targetId === locationId.value ? () => adminApi.moveDevice(targetId, id, zoneId ?? null) : undefined),
		renameDevice: (id, name) => save(() => devicesApi.renameDevice(id, name.trim()), () => adminApi.rename(locationId.value, id, name.trim())),
		removeDevice: id => save(() => devicesApi.removeDevice(id)),
	};
});

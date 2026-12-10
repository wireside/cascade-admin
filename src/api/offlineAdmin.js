import { authTokenKey } from "@/api/centralAuth";

function adminOrigin(value) {
	try {
		const url = new URL(value);
		if (!url.username && !url.password && (url.protocol === "https:" ||
			url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))) return url.origin;
	} catch { return ""; }
}

const origin = adminOrigin(import.meta.env?.VITE_OFFLINE_ADMIN_URL);
const key = "offline-session-grant";
const valid = grant => typeof grant?.token === "string" && grant.token && grant.locationId && Date.parse(grant.expiresAtUtc) > Date.now();
let preparation;
let lastAttempt;

function read(storage, name) {
	try { return JSON.parse(storage?.getItem(name) ?? "null"); } catch { return null; }
}

function authToken() { return globalThis.localStorage?.getItem(authTokenKey); }
function centralUserId() { return read(globalThis.localStorage, "auth-user")?.id; }

function grant() {
	const stored = read(globalThis.sessionStorage, key);
	if (valid(stored) && (authToken() ? centralUserId() === stored.userId : stored.user?.id === stored.userId)) return stored;
	return null;
}

function save(value) { globalThis.sessionStorage?.setItem(key, JSON.stringify(value)); }
function clear() {
	preparation = null;
	lastAttempt = null;
	globalThis.sessionStorage?.removeItem(key);
}

async function request(path = "", { token, query, method = "GET", body, signal, timeout = 3500 } = {}) {
	if (!origin) throw new Error("adminUnavailable");
	const search = query ? "?" + new URLSearchParams(query) : "";
	const deadline = AbortSignal.timeout(timeout);
	const headers = token ? { Authorization: `Bearer ${token}` } : {};
	if (body) headers["Content-Type"] = "application/json";
	let response;
	try {
		response = await fetch(`${origin}/OfflineSessions${path ? "/" + path : ""}${search}`, {
			method, headers, body: body && JSON.stringify(body), cache: "no-store",
			signal: signal ? AbortSignal.any([signal, deadline]) : deadline,
		});
	} catch { throw new Error("adminUnavailable"); }
	if (response.status === 204) return;
	const data = await response.json().catch(() => null);
	if (!response.ok) {
		const error = new Error(data?.message || ({ 401: "grantRequired", 403: "grantRequired", 404: "notFound", 409: "conflict" })[response.status] || "adminUnavailable");
		error.status = response.status;
		throw error;
	}
	return data;
}

async function authorized(path, locationId, options) {
	const current = grant();
	if (!current || locationId !== current.locationId) throw new Error("grantRequired");
	try {
		const data = await request(path, { ...options, token: current.token });
		if (grant()?.token !== current.token) throw new Error("grantRequired");
		return data;
	} catch (error) {
		if (error.status === 401 && grant()?.token === current.token) clear();
		throw error;
	}
}

export const adminApi = {
	configured: Boolean(origin),
	async isReachable() {
		if (!origin) return false;
		try {
			const response = await fetch(`${origin}/`, { cache: "no-store", redirect: "error", signal: AbortSignal.timeout(3500) });
			return response.ok;
		} catch {
			return false;
		}
	},
	location: () => grant()?.locationId,
	offlineUser: () => !authToken() ? grant()?.user ?? null : null,
	clear,
	async prepare(preferredLocation, clients = []) {
		const token = authToken(), userId = centralUserId(), current = grant();
		if (!origin || !token || !userId) return;
		const activeClubs = clients.filter(client => client.device?.id).map(client => client.device.locationId || client.locationId);
		const locations = [...new Set([preferredLocation, current?.locationId, ...activeClubs].filter(Boolean))];
		if (!locations.length) return;
		if (current && (!preferredLocation || preferredLocation === current.locationId ||
			activeClubs.includes(current.locationId) && !activeClubs.includes(preferredLocation)) &&
			Date.parse(current.expiresAtUtc) > Date.now() + 300_000) return;
		const selection = locations.join(",");
		if (lastAttempt?.selection === selection && lastAttempt.token === token && Date.now() - lastAttempt.time < 30_000) return;
		lastAttempt = { selection, token, time: Date.now() };
		const attempt = preparation = {};
		const isCurrent = () => attempt === preparation && token === authToken() && userId === centralUserId();
		for (const locationId of locations) {
			try {
				const data = await request("Authorize", { token, method: "POST", query: { locationId, operatorId: userId }, timeout: 7500 });
				if (!isCurrent()) return;
				if (valid(data) && data.locationId === locationId) {
					save({ token: data.token, locationId, expiresAtUtc: data.expiresAtUtc, userId });
					return;
				}
			} catch (error) {
				if (!isCurrent() || ![401, 403, 404].includes(error.status)) return;
				if (grant()?.locationId === locationId && [401, 403].includes(error.status)) globalThis.sessionStorage?.removeItem(key);
			}
		}
	},
	async login({ phone, password }) {
		const data = await request("Login", { method: "POST", body: { login: phone, password }, timeout: 6000 });
		if (!valid(data) || !data.user?.id) throw new Error("adminUnavailable");
		clear();
		save({ ...data, userId: data.user.id });
		return data.user;
	},
	async logout() {
		const token = grant()?.token;
		clear();
		if (token) await request("Logout", { token, method: "POST", timeout: 2500 }).catch(() => {});
	},
	async catalog(locationId = grant()?.locationId) {
		const current = grant();
		if (!current) throw new Error("grantRequired");
		if (locationId !== current.locationId) {
			const data = await authorized("SwitchClub", current.locationId, { method: "POST", query: { locationId } });
			if (!valid(data) || data.locationId !== locationId) throw new Error("grantRequired");
			save({ ...current, token: data.token, locationId, expiresAtUtc: data.expiresAtUtc });
		}
		const data = await authorized("Catalog", locationId);
		if (data?.location?.id !== locationId || !Array.isArray(data.locations) || !Array.isArray(data.zones) ||
			!Array.isArray(data.devices) || !Array.isArray(data.connections)) throw new Error("noCatalog");
		return data;
	},
	connections: locationId => authorized("Connections", locationId),
	tariffs: () => authorized("Tariffs", grant()?.locationId),
	updateTariff: (id, body) => authorized("UpdateTariff", grant()?.locationId, { method: "POST", query: { id }, body, timeout: 8000 }),
	mapState: (locationId, signal) => authorized("Catalog", locationId, { signal }),
	saveMap: (locationId, plan) => authorized("SaveClubMap", locationId,
		{ method: "POST", query: { locationId }, body: plan, timeout: 8000 }),
	details: (locationId, id, signal) => authorized("DeviceNetwork", locationId, { query: { id }, signal }),
	rename: (locationId, id, name) => authorized("RenameDevice", locationId, { method: "POST", query: { id }, body: { name } }),
	moveDevice: (locationId, id, zoneId) => authorized("MoveDevice", locationId, { method: "POST", query: { id }, body: { zoneId } }),
	async session(device, body) {
		const data = await authorized("", device.locationId, { query: { deviceId: device.id, fingerprint: device.fingerprint },
			method: body ? "POST" : "GET", body, timeout: 8000 });
		if (!data || !("session" in data)) throw new Error("adminUnavailable");
		const session = data.session;
		return session ? { ...session, id: session.sessionId, statusChangedAt: session.statusChangedAtUtc } : null;
	},
};

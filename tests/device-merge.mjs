import assert from "node:assert/strict";
import path from "node:path";
import { rolldown } from "rolldown";
import { createPinia, setActivePinia } from "pinia";
import { compileScript, parse } from "@vue/compiler-sfc";
import { transformVueSFC } from "@vue-macros/reactivity-transform/api";
import { proxyRefs } from "vue";

const bundle = await rolldown({
	input: "catalog-test",
	external: ["vue", "pinia"],
	resolve: { alias: { "@": path.resolve("src") } },
	plugins: [{
		name: "catalog-test",
		resolveId: id => id === "catalog-test" ? id : undefined,
		transform(code, id) {
			if (id.endsWith("offlineAdmin.js")) return code.replace("import.meta.env?.VITE_OFFLINE_ADMIN_URL", JSON.stringify("http://127.0.0.1:5246"));
			if (!id.endsWith("DevicesSectionPanel.vue")) return;
			const { descriptor } = parse(transformVueSFC(code, id)?.code ?? code, { filename: id });
			const script = compileScript(descriptor, { id: "devices-test" }).content;
			return 'import { watch, ref as modelRef } from "vue"; const useEventListener = () => {};\n'
				+ script.replace(/_useModel\(__props, "selection"\)/, "modelRef([])");
		},
		load: id => id === "catalog-test"
			? 'export { useDeviceCatalogStore } from "@/store/deviceCatalog"; export { client } from "@/client/client.gen"; export { adminApi } from "@/api/offlineAdmin"; export { default as DevicesSectionPanel } from "@/components/devices/DevicesSectionPanel.vue";'
			: undefined,
	}],
});
const { output } = await bundle.generate({ format: "esm", paths: id => import.meta.resolve(id) });
await bundle.close();
const { useDeviceCatalogStore, client, adminApi, DevicesSectionPanel } = await import(`data:text/javascript;base64,${Buffer.from(output[0].code).toString("base64")}`);
const storage = () => {
	const values = new Map();
	return { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, String(value)), removeItem: key => values.delete(key) };
};
Object.defineProperties(globalThis, { localStorage: { value: storage() }, sessionStorage: { value: storage() } });
setActivePinia(createPinia());
const store = useDeviceCatalogStore();
const calls = [];
const device = { id: "pc", name: "PC", zoneId: "zone", fingerprint: "pc-fp", clientServiceVersion: "1.2.3" };
const pages = {
	"/Organization/Index": [{ id: "org", name: "Org" }],
	"/Cluster/Index": [{ id: "cluster", name: "Cluster" }],
	"/Location/Index": [{ id: "club", name: "Club" }, { id: "other", name: "Other" }],
	"/Zone/Index": [{ id: "zone", name: "Zone" }],
	"/Device/Index": [device, { id: "spare", name: "Spare" }],
};
let centralStatus = 200;
client.setConfig({ baseUrl: "http://central.test", fetch: async request => {
	if (centralStatus !== 200) return new Response(null, { status: centralStatus });
	const url = new URL(request.url);
	calls.push({ url, method: request.method, body: await request.text() });
	if (url.pathname === "/Client/Index") return Response.json([
		{ fingerprint: "pc-fp", locationId: "club", device: { id: "pc", locationId: "club" } },
		{ fingerprint: "new-fp", connectionId: "new", locationId: "club", clientName: "New" },
	]);
	if (url.pathname === "/Device/Network") return Response.json({
		ip: "192.0.2.11", mac: "ABCDEF012345", activeApplication: "Real game",
		hardware: { processor: "CPU", rams: [{ name: "RAM", bytes: 1073741824 }], disks: [{ name: "C:", totalBytes: 2147483648, freeBytes: 1073741824 }] },
	});
	if (request.method !== "GET") return new Response(null, { status: 204 });
	assert.ok(pages[url.pathname], url.pathname);
	const items = url.searchParams.get("locationId") === "other" ? [] : pages[url.pathname];
	const page = Number(url.searchParams.get("page"));
	return Response.json({ items: items.slice(page - 1, page), pages: items.length });
} });
assert.deepEqual(store.devices, []);
await store.initialize();
assert.equal(store.locations.length, 2);
assert.equal(store.locationId, "club");
assert.equal(store.getDeviceById("pc").online, true);
store.loadLocalBookings("operator-a");
assert.equal(store.setLocalBooking("pc", "18:30"), true);
assert.equal(store.getDeviceById("pc").nextBookingTime, "18:30");
await store.loadLocation("club");
assert.equal(store.getDeviceById("pc").nextBookingTime, "18:30");
assert.equal(store.setLocalBooking("pc", "19:15"), true);
assert.equal(store.getDeviceById("pc").nextBookingTime, "19:15");
const reloaded = useDeviceCatalogStore(createPinia());
reloaded.loadLocalBookings("operator-a");
await reloaded.initialize();
assert.equal(reloaded.getDeviceById("pc").nextBookingTime, "19:15");
reloaded.loadLocalBookings("operator-b");
assert.equal(reloaded.getDeviceById("pc").nextBookingTime, undefined);
reloaded.loadLocalBookings("operator-a");
assert.equal(reloaded.getDeviceById("pc").nextBookingTime, "19:15");
assert.equal(store.setLocalBooking("pc", ""), true);
assert.equal(store.getDeviceById("pc").nextBookingTime, undefined);
reloaded.loadLocalBookings("operator-a");
assert.equal(reloaded.getDeviceById("pc").nextBookingTime, undefined);
calls.length = 0;
await store.loadLocation("club");
assert.equal(store.getDeviceById("pc").app, "Cascade [v.1.2.3]");
assert.equal(store.devices.length, 2);
const selectionChanges = [];
const panel = proxyRefs(DevicesSectionPanel.setup({ filter: "all" }, {
	expose() {}, emit: (event, rows) => { if (event === "selection-change") selectionChanges.push(rows.map(row => row.id)); },
}));
panel.onSelectionChange("zone", []);
panel.onSelectionChange("zone", [device]);
panel.onSelectionChange("zone", [{ ...device, name: "Refreshed PC" }]);
panel.onSelectionChange("zone", []);
assert.deepEqual(selectionChanges, [["pc"], []], "Only a change of selected device IDs may open or close the details panel");
assert.equal(store.unregisteredClients[0].fingerprint, "new-fp");
assert.equal(calls.filter(({ url }) => url.pathname === "/Device/Index").length, 2);
await store.loadDetails("pc");
assert.equal(store.getDeviceById("pc").app, "Real game");
assert.equal(store.getDeviceById("pc").processor, "CPU");
assert.equal(store.getDeviceById("pc").network.mac, "AB:CD:EF:01:23:45");
assert.equal(store.getDeviceById("pc").disks[0].freeGb, 1);
await store.createGroup("New zone");
await store.renameGroup("zone", "Renamed zone");
await store.registerDevice("new-fp", "New", "zone");
await store.moveDevice("pc", "other", null);
await store.renameDevice("pc", "Renamed");
await store.removeDevice("pc");
const writes = calls.filter(({ method }) => method !== "GET");
assert.deepEqual(writes.map(({ url }) => url.pathname), ["/Zone/Create", "/Zone/Rename", "/Client/Register", "/Device/Move", "/Device/Rename", "/Device/Delete"]);
assert.equal(writes[2].url.searchParams.get("fingerprint"), "new-fp");
assert.deepEqual(JSON.parse(writes[3].body), { organizationId: "org", locationId: "other", zoneId: null });
await store.loadLocation("other");
assert.deepEqual(store.devices, []);
const operator = { id: "operator", userName: "Operator" };
const expiresAtUtc = new Date(Date.now() + 600_000).toISOString();
let adminAvailable = true;
let cachedClub = "club";
let cachedDevice = { ...device, locationId: cachedClub, name: "Cached PC" };
let cachedSession = null;
const adminCalls = [];
globalThis.fetch = async (input, options) => {
	if (!adminAvailable) throw new TypeError("Admin down");
	const url = new URL(input);
	if (url.pathname === "/") {
		assert.equal(options.cache, "no-store");
		assert.equal(new Headers(options.headers).has("Authorization"), false);
		return new Response("Admin is running");
	}
	const body = options.body ? JSON.parse(options.body) : null;
	adminCalls.push({ path: url.pathname, token: options.headers.Authorization, body, location: url.searchParams.get("locationId") });
	const currentGrant = () => ({ token: `grant-${cachedClub}`, user: operator, locationId: cachedClub, expiresAtUtc });
	if (url.pathname.endsWith("/Login")) return Response.json(currentGrant());
	if (url.pathname.endsWith("/Authorize")) {
		return url.searchParams.get("locationId") === cachedClub ? Response.json(currentGrant()) : new Response(null, { status: 403 });
	}
	assert.equal(options.headers.Authorization, `Bearer grant-${cachedClub}`);
	if (url.pathname.endsWith("/SwitchClub")) {
		cachedClub = url.searchParams.get("locationId");
		cachedDevice = { ...cachedDevice, locationId: cachedClub };
		return Response.json(currentGrant());
	}
	if (url.pathname.endsWith("/MoveDevice")) {
		assert.equal(url.searchParams.get("id"), "pc");
		cachedDevice.zoneId = body.zoneId;
		return new Response(null, { status: 204 });
	}
	const locations = [{ id: "club", title: "Cached Club" }, { id: "other", title: "Cached Other" }];
	const connections = [{ fingerprint: device.fingerprint, locationId: cachedClub }];
	if (url.pathname.endsWith("/Catalog")) return Response.json({ location: locations.find(club => club.id === cachedClub),
		locations, devices: [cachedDevice], connections, zones: pages["/Zone/Index"] });
	if (url.pathname.endsWith("/Connections")) return Response.json(connections);
	if (url.pathname.endsWith("/DeviceNetwork")) return Response.json({ ip: "192.0.2.3", mac: "ABCDEF012345", hardware: { processor: "Cached CPU" } });
	if (url.pathname.endsWith("/RenameDevice")) {
		cachedDevice.name = body.name;
		return Response.json({ name: body.name });
	}
	if (url.pathname === "/OfflineSessions") {
		if (body?.action === "start") cachedSession = {
			sessionId: "session", deviceId: "pc", status: 1, duration: body.duration, statusChangedAtUtc: "2026-12-06T10:00:00Z",
		};
		if (body?.action === "pause") cachedSession.status = 0;
		if (body?.action === "resume") cachedSession.status = 1;
		if (body?.action === "finish") cachedSession = null;
		return Response.json({ connected: true, session: cachedSession });
	}
	return new Response(null, { status: 204 });
};
localStorage.setItem("auth-token", "central-token");
localStorage.setItem("auth-user", JSON.stringify(operator));
await store.loadLocation("other");
await new Promise(setImmediate);
assert.equal(adminCalls.find(call => call.path.endsWith("/Authorize") && call.location === "club")?.token, "Bearer central-token",
	"Admin must prepare the reachable club even while a club served only by Central is selected");
assert.equal(store.locationId, "other");
centralStatus = 403;
await store.loadLocation("other");
assert.equal(store.mode, "primary");
centralStatus = 503;
await store.refreshAvailability();
assert.equal(store.mode, "fallback");
assert.equal(store.getDeviceById("pc").name, "Cached PC");
assert.equal(store.getDeviceById("pc").online, true);
await store.loadLocation("other");
assert.equal(store.locationId, "other");
assert.equal(store.locations.length, 2);
await store.loadDetails("pc");
assert.equal(store.getDeviceById("pc").processor, "Cached CPU");
assert.equal(await store.renameDevice("pc", "Offline name"), true);
assert.equal(store.getDeviceById("pc").name, "Offline name");
assert.equal(await store.moveDevice("pc", "other", "zone"), true);
assert.equal(store.getDeviceById("pc").zoneId, "zone");
assert.equal(await store.moveDevice("pc", "club", null), false);
assert.equal(await store.moveDevice("pc", "other", null), true);
assert.equal(store.getDeviceById("pc").zoneId, null);
assert.deepEqual(adminCalls.filter(call => call.path.endsWith("/MoveDevice")).map(call => call.body), [{ zoneId: "zone" }, { zoneId: null }]);
const started = await store.changeSession(store.getDeviceById("pc"), "start", null, "60");
assert.equal(started.id, "session");
assert.equal(started.duration, "01:00:00");
const offlineDevice = store.getDeviceById("pc");
assert.equal((await store.readSession(offlineDevice)).id, started.id);
assert.equal((await store.changeSession(offlineDevice, "pause", started.id)).status, 0);
assert.equal((await store.changeSession(offlineDevice, "resume", started.id)).status, 1);
assert.equal(await store.changeSession(offlineDevice, "finish", started.id), null);
assert.deepEqual(adminCalls.filter(call => call.path === "/OfflineSessions" && call.body).map(call => [call.body.action, call.body.sessionId]),
	[["start", null], ["pause", "session"], ["resume", "session"], ["finish", "session"]]);
adminAvailable = false;
await store.refreshAvailability();
assert.equal(store.mode, "offline");
assert.equal(store.devices.length, 0);
adminAvailable = true;
await store.refreshAvailability();
assert.equal(store.mode, "fallback");
const grantKey = "offline-session-grant";
const savedGrant = sessionStorage.getItem(grantKey);
sessionStorage.setItem(grantKey, JSON.stringify({ ...JSON.parse(savedGrant), expiresAtUtc: new Date(0).toISOString() }));
await store.refreshAvailability();
assert.equal(store.connectionMode, "fallback", "Admin remains reachable after the club grant expires");
assert.equal(store.mode, "offline");
assert.equal(store.usingAdmin, false);
assert.deepEqual(store.devices, []);
assert.equal(await store.renameDevice("pc", "No grant"), false);
adminAvailable = false;
await store.refreshAvailability();
assert.equal(store.connectionMode, "offline");
adminAvailable = true;
await store.refreshAvailability();
assert.equal(store.connectionMode, "fallback");
assert.deepEqual(store.devices, []);
sessionStorage.setItem(grantKey, savedGrant);
await store.refreshAvailability();
assert.equal(store.connectionMode, "fallback");
assert.equal(store.getDeviceById("pc").name, "Offline name");
centralStatus = 200;
await store.refreshAvailability();
assert.equal(store.mode, "primary");
assert.equal(store.connectionMode, "primary");
assert.deepEqual(store.devices, []);
localStorage.removeItem("auth-token");
localStorage.removeItem("auth-user");
await adminApi.login({ phone: "operator@example.test", password: "example" });
assert.equal(adminApi.offlineUser().id, operator.id);
assert.deepEqual(adminCalls.at(-1).body, { login: "operator@example.test", password: "example" });
await adminApi.logout();
assert.equal(adminApi.offlineUser(), null);
console.log("PASS Central and Admin device catalogs");

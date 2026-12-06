import assert from "node:assert/strict";
import path from "node:path";
import { rolldown } from "rolldown";
import { createPinia, setActivePinia } from "pinia";

const bundle = await rolldown({
	input: "catalog-test",
	external: ["vue", "pinia"],
	resolve: { alias: { "@": path.resolve("src") } },
	plugins: [{
		name: "catalog-test",
		resolveId: id => id === "catalog-test" ? id : undefined,
		load: id => id === "catalog-test" ? 'export { useDeviceCatalogStore } from "@/store/deviceCatalog"; export { client } from "@/client/client.gen";' : undefined,
	}],
});
const { output } = await bundle.generate({ format: "esm", paths: id => import.meta.resolve(id) });
await bundle.close();
const { useDeviceCatalogStore, client } = await import(`data:text/javascript;base64,${Buffer.from(output[0].code).toString("base64")}`);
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
client.setConfig({ baseUrl: "http://central.test", fetch: async request => {
	const url = new URL(request.url);
	calls.push({ url, method: request.method, body: await request.text() });
	if (url.pathname === "/Client/Index") return Response.json([
		{ fingerprint: "pc-fp", device: { id: "pc" } },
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
assert.equal(store.getDeviceById("pc").app, "Cascade [v.1.2.3]");
assert.equal(store.devices.length, 2);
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
console.log("PASS Central device catalog");

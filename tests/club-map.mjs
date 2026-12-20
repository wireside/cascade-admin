import assert from "node:assert/strict";
import path from "node:path";
import { rolldown } from "rolldown";

const bundle = await rolldown({
	input: "map-test",
	resolve: { alias: { "@": path.resolve("src") } },
	plugins: [{
		name: "map-test",
		resolveId: id => id === "map-test" ? id : undefined,
		load: id => id === "map-test"
			? 'export * from "@/api/clubMap"; export { client } from "@/client/client.gen"; export { adminApi } from "@/api/offlineAdmin";' : undefined,
		transform: (code, id) => id.endsWith("offlineAdmin.js")
			? code.replace("import.meta.env?.VITE_OFFLINE_ADMIN_URL", JSON.stringify("http://127.0.0.1:5246")) : undefined,
	}],
});
const { output } = await bundle.generate({ format: "esm" });
await bundle.close();
const { client, adminApi, loadClubMap, saveClubMap, reconcileClubMap } = await import(`data:text/javascript;base64,${Buffer.from(output[0].code).toString("base64")}`);
const toilet = { id: "wc", type: "toilet", x: 0, y: 0 };
const pc = { id: "pc-element", type: "device", deviceId: "pc", x: 1, y: 1 };
const removed = { id: "removed", type: "device", deviceId: "gone", x: 1, y: 0 };
const saved = { gridSize: { width: 2, height: 2 }, elements: [toilet, pc, removed] };
const devices = [{ id: "pc" }, { id: "new" }, { id: "third" }, { id: "fourth" }];
const view = reconcileClubMap(saved, devices);
assert.deepEqual(view.elements.slice(0, 2), [toilet, pc]);
assert.deepEqual(view.elements.filter(element => element.deviceId).map(element => element.deviceId), devices.map(device => device.id));
assert.equal(view.gridSize.height, 3);
const reset = reconcileClubMap(saved, devices, true);
assert.deepEqual(reset.elements[0], toilet);
assert.deepEqual([reset.elements[1].x, reset.elements[1].y], [1, 0]);
assert.equal(saved.elements.length, 3);
const storage = new Map();
Object.defineProperty(globalThis, "sessionStorage", { value: {
	getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value), removeItem: key => storage.delete(key),
} });
const centralPlans = new Map([["club", saved]]);
const centralCalls = [];
client.setConfig({ baseUrl: "http://central.test", fetch: async request => {
	const url = new URL(request.url);
	const club = url.searchParams.get("locationId");
	centralCalls.push([request.method, url.pathname, club]);
	if (request.method === "PUT") centralPlans.set(club, await request.json());
	else if (centralPlans.has(club)) return Response.json(centralPlans.get(club));
	return new Response(null, { status: 204 });
} });
let offlinePlan = saved, offlinePending = false;
globalThis.fetch = async (input, options) => {
	const url = new URL(input);
	if (url.pathname === "/OfflineSessions/Login") return Response.json({
		token: "grant", expiresAtUtc: new Date(Date.now() + 60_000).toISOString(), locationId: "club", user: { id: "operator" },
	});
	assert.equal(options.headers.Authorization, "Bearer grant");
	if (url.pathname === "/OfflineSessions/SaveClubMap") {
		assert.equal(url.searchParams.get("locationId"), "club");
		assert.equal(options.method, "POST");
		offlinePlan = JSON.parse(options.body);
		offlinePending = true;
	}
	return Response.json({ clubMapJson: JSON.stringify(offlinePlan), clubMapPending: offlinePending });
};
assert.deepEqual(await loadClubMap("club", false, false), { plan: saved, pending: false });
assert.deepEqual(await loadClubMap("other", false, false), { plan: null, pending: false });
await saveClubMap("other", reset, false);
assert.deepEqual(await loadClubMap("other", false, false), { plan: reset, pending: false });
assert.equal(centralCalls.at(-2)[1], "/ClubMap/Save");
await adminApi.login({ phone: "test@example.test", password: "example" });
assert.deepEqual(await loadClubMap("club", true, false), { plan: saved, pending: false });
const write = await saveClubMap("club", reset, true);
assert.deepEqual(write, { plan: reset, pending: true });
assert.deepEqual(await loadClubMap("club", false, true), write);
assert.deepEqual(await loadClubMap("club", false, false), write);
assert.equal(centralCalls.filter(([, , club]) => club === "club").length, 1, "Do not replace an Admin edit with the old Central plan");
offlinePending = false;
centralPlans.set("club", reset);
assert.deepEqual(await loadClubMap("club", false, true), { plan: reset, pending: false });
assert.deepEqual(centralCalls.at(-1), ["GET", "/ClubMap/Index", "club"]);
console.log("PASS club map reset, club isolation, and Admin replay");

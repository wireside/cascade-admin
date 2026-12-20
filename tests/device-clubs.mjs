import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { rolldown } from "rolldown";
import { createPinia, setActivePinia } from "pinia";

const scenario = process.argv[2], root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
globalThis.localStorage = { getItem: key => key === "auth-token" ? "clubs-token" : null };
const requests = [], pageFailures = scenario === "later-page-error";
let fail = pageFailures;
const clubs = [{ id: "l1", clusterId: "c1", name: "Club without Admin" }, { id: "l2", clusterId: "c1", name: "Another club without Admin" }, { id: "empty", clusterId: "c1", name: "Empty club" }];
const zones = clubs.slice(0, 2).flatMap(club => [1, 2].map(n => ({ id: `${club.id}-z${n}`, locationId: club.id, name: `Zone ${n}` })));
const devices = clubs.slice(0, 2).flatMap(club => Array.from({ length: 200 }, (_, n) => ({
    id: `${club.id}-pc${n + 1}`, fingerprint: `FP-${club.id}-pc${n + 1}`, locationId: club.id, zoneId: `${club.id}-z${n < 100 ? 1 : 2}`, name: `PC ${n + 1}`,
})));
globalThis.fetch = async request => {
    const url = new URL(request.url); requests.push(url);
    assert.equal(request.method, "GET"); assert.equal(request.headers.get("Authorization"), "Bearer clubs-token");
    assert.equal(request.cache, "no-store");
    if (url.pathname === "/Client/Index") return scenario === "connections-error" ? new Response("Unavailable", { status: 503 }) : Response.json([]);
    const fixtures = {
        "/Organization/Index": [{ id: "o1", name: "Org" }],
        "/Cluster/Index": [{ id: "c1", organizationId: "o1", name: "Cluster" }],
        "/Location/Index": clubs, "/Zone/Index": zones, "/Device/Index": devices,
    };
    let items = fixtures[url.pathname]; assert.ok(items, `Unexpected request: ${url.pathname}`);
    for (const key of ["organizationId", "clusterId", "locationId"]) if (url.searchParams.has(key)) items = items.filter(item => item[key] === url.searchParams.get(key));
    const page = Number(url.searchParams.get("page")), size = Number(url.searchParams.get("pageSize"));
    assert.equal(size, 100); assert.ok(page >= 1);
    if (fail && url.pathname === "/Device/Index" && page === 2) return new Response("Second page unavailable", { status: 503 });
    return Response.json({ items: items.slice((page - 1) * size, page * size), page, pageSize: size, pages: Math.ceil(items.length / size), total: items.length });
};
const bundle = await rolldown({ input: "clubs-test", platform: "node", external: ["vue", "pinia"],
    resolve: { alias: { "@": path.join(root, "src") } }, plugins: [{
        name: "clubs-test", resolveId: id => id === "clubs-test" ? id : undefined,
        load: id => id === "clubs-test" ? `export {useDeviceCatalogStore as useDevicesStore} from '@/store/deviceCatalog'; export { configureCentralClient } from '@/../tests/central-client-test';` : undefined,
    }] });
const { output } = await bundle.generate({ format: "esm", paths: id => import.meta.resolve(id) }); await bundle.close();
const c = await import(`data:text/javascript;base64,${Buffer.from(output[0].code).toString("base64")}`);
c.configureCentralClient("http://central.test"); setActivePinia(createPinia()); const store = c.useDevicesStore();
await store.initialize(); assert.deepEqual(store.locations.map(club => club.id), ["l1", "l2", "empty"]);
if (pageFailures) {
    assert.equal(store.mode, "offline");
    assert.equal(store.devices.length, 0, "A failed second page must not look like a complete first page");
    assert.ok(!requests.some(url => url.pathname === "/Client/Index"));
    fail = false; await store.loadLocation(); assert.equal(store.error, "");
}
assert.equal(store.devices.length, 200, "The catalogue must load devices beyond the first 100 records");
assert.equal(new Set(store.devices.map(device => device.id)).size, 200);
assert.ok(store.getDeviceById("l1-pc200")); assert.equal(store.getDeviceById("l1-pc200").fingerprint, "FP-l1-pc200");
assert.deepEqual(store.bootcamps.filter(group => !group.unassigned).map(group => group.devices.length), [100, 100]);
const pages = club => requests.filter(url => url.pathname === "/Device/Index" && url.searchParams.get("locationId") === club).map(url => Number(url.searchParams.get("page")));
assert.deepEqual(pages("l1"), pageFailures ? [1, 2, 1, 2] : [1, 2]);
if (scenario === "connections-error") {
    assert.equal(store.error, "");
    assert.ok(store.devices.every(device => device.online === null));
} else {
    assert.ok(store.devices.every(device => device.online === false));
}
if (scenario === "switch-club") {
    await store.loadLocation("l2"); assert.equal(store.locationId, "l2"); assert.equal(store.devices.length, 200);
    assert.deepEqual(pages("l2"), [1, 2]); assert.ok(store.devices.every(device => device.locationId === "l2"));
    assert.equal(store.getDeviceById("l1-pc1"), undefined); assert.equal(store.getDeviceById("l2-pc200").fingerprint, "FP-l2-pc200");
    await store.loadLocation(); assert.equal(store.locationId, "l2"); assert.equal(store.devices.length, 200);
    assert.deepEqual(pages("l2"), [1, 2, 1, 2]);
}
if (scenario === "empty-club") {
    await store.loadLocation("empty"); assert.equal(store.locationId, "empty"); assert.equal(store.devices.length, 0);
    assert.equal(store.error, ""); assert.deepEqual(pages("empty"), [1]);
}
assert.ok(!requests.some(url => url.pathname.startsWith("/Admin/")), "Saved clubs must not depend on connected Admins");
assert.equal(requests.filter(url => url.pathname === "/Device/Placement").length, 0, "Club loading must use fingerprints from the device list");
assert.equal(store.selectedOrganizationId, "o1");
store.reset();
assert.equal(store.locationId, "");
assert.deepEqual(store.locations, []);
assert.equal(store.selectedOrganizationId, "o1");
console.log(`PASS clubs_${scenario}`);

import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { rolldown } from "rolldown";
import { createPinia, setActivePinia } from "pinia";

const scenario = process.argv[2], root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
globalThis.localStorage = { getItem: key => key === "auth-token" ? "connection-token" : key === "app-language" ? (scenario === "ui-ru" ? "ru" : "en") : null };
let fail = ["error", "retry"].includes(scenario), release, started;
const pending = new Promise(resolve => { release = resolve; }), connectionStarted = new Promise(resolve => { started = resolve; });
const requests = [];
let clients = [
    { connectionId: "c-other", fingerprint: "OTHER", clientName: "Other club PC", locationId: "l2", device: null },
    { connectionId: "c-real", fingerprint: "FP-d1", clientName: "Client name differs", locationId: "l2", device: { id: "incorrect-id" } },
    { connectionId: "c-same-name", fingerprint: "FP-unregistered", clientName: "Saved PC", locationId: "l1", device: null },
    { connectionId: "c-moved", fingerprint: "FP-moved", clientName: "Registered elsewhere", locationId: "l1", device: { id: "elsewhere" } },
];
globalThis.fetch = async request => {
    const url = new URL(request.url); requests.push(url);
    assert.equal(request.headers.get("Authorization"), "Bearer connection-token"); assert.equal(request.method, "GET");
    if (url.pathname === "/Client/Index") {
        started();
        if (["loading", "stale"].includes(scenario) && requests.filter(item => item.pathname === "/Client/Index").length === 1) await pending;
        if (fail) return new Response("Internal details", { status: 503 });
        return Response.json(scenario === "invalid" ? { items: clients } : clients);
    }
    const fixtures = {
        "/Organization/Index": [{ id: "o1", name: "Org" }],
        "/Cluster/Index": [{ id: "c1", name: "Cluster" }],
        "/Location/Index": [{ id: "l1", name: "Club 1" }, { id: "l2", name: "Club 2" }],
        "/Zone/Index": [],
        "/Device/Index": url.searchParams.get("locationId") === "l1"
            ? [{ id: "d1", name: "Saved PC", fingerprint: "FP-d1" }, { id: "d2", name: "Disconnected PC", fingerprint: "FP-d2" }]
            : [{ id: "d3", name: "Another saved PC", fingerprint: "FP-d3" }],
    };
    const items = fixtures[url.pathname]; assert.ok(items, `Unexpected request ${url.pathname}`);
    return Response.json({ items, page: 1, pageSize: 100, pages: 1, total: items.length });
};
const bundle = await rolldown({ input: "connections-test", platform: "node", external: ["vue", "pinia", "vue-i18n"],
    resolve: { alias: { "@": path.join(root, "src") } }, plugins: [{
        name: "connections-test", resolveId: id => id === "connections-test" ? id : undefined,
        load: id => id === "connections-test" ? `export {useDeviceCatalogStore as useDevicesStore} from '@/store/deviceCatalog'; export { configureCentralClient } from '@/../tests/central-client-test';` : undefined,

    }] });
const { output } = await bundle.generate({ format:"esm", paths:id=>import.meta.resolve(id) }); await bundle.close();
const c = await import(`data:text/javascript;base64,${Buffer.from(output[0].code).toString("base64")}`);
c.configureCentralClient("http://central.test"); const pinia=createPinia();setActivePinia(pinia);const store=c.useDevicesStore();

if (scenario === "empty") clients=[];
if (["loading", "stale"].includes(scenario)) {
    const first=store.loadLocation("l1");
    await Promise.race([connectionStarted,new Promise((_,reject)=>setTimeout(()=>reject(new Error("Client/Index was not requested")),2000))]);
    assert.equal(store.devices.length,2); assert.equal(store.getDeviceById("d1").online,null);
    if(scenario==="stale") {
        clients=[{fingerprint:"FP-d3",locationId:"l2",connectionId:"latest"}];await store.loadLocation("l2");
        assert.equal(store.getDeviceById("d3").online,true);clients=[];
    }
    release();await first;
    if(scenario==="loading") assert.equal(store.getDeviceById("d1").online,true);
    else {assert.equal(store.locationId,"l2");assert.equal(store.getDeviceById("d3").online,true);assert.equal(store.devices.length,1);}
} else {
    await store.loadLocation("l1");
    assert.ok(requests.some(url=>url.pathname==="/Client/Index"),"Connections must be loaded from Client/Index");
    assert.equal(store.devices.length,2,"Disconnected saved devices must remain visible");
    if(["error","retry","invalid"].includes(scenario)) {
        assert.equal(store.error,"");assert.equal(store.getDeviceById("d1").online,null);

        if(scenario==="retry") {fail=false;await store.loadLocation();assert.equal(store.getDeviceById("d1").online,true);}
    } else {
        assert.equal(store.getDeviceById("d1").online,scenario!=="empty");
        assert.equal(store.getDeviceById("d2").online,false,"A matching name is not a matching fingerprint");
        assert.deepEqual(store.unregisteredClients.map(client=>client.fingerprint),scenario==="empty"?[]:["FP-unregistered"]);
        if(scenario==="refresh") {
            clients=[];await store.loadLocation();assert.equal(store.devices.length,2);assert.equal(store.getDeviceById("d1").online,false);
            fail=true;await store.loadLocation();assert.equal(store.getDeviceById("d1").online,null);
            fail=false;clients=[{fingerprint:"FP-d2",locationId:"l1"}];await store.loadLocation();assert.equal(store.getDeviceById("d2").online,true);
        }
    }

}
assert.ok(!requests.some(url=>url.pathname.startsWith("/Session/")||url.pathname.startsWith("/Admin/")));
console.log(`PASS connections_${scenario}`);

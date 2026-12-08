import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { rolldown } from "rolldown";
import { parse, compileScript } from "@vue/compiler-sfc";
import { createRenderer, h, nextTick } from "vue";
import { createPinia, disposePinia } from "pinia";
import { PiniaColada } from "@pinia/colada";

const scenario = process.argv[2], root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
globalThis.localStorage = { getItem: key => key === "auth-token" ? "diagnostics-token" : key === "app-language" ? "ru" : null };
const intervals = new Map();
globalThis.window = { setInterval: callback => { const id = intervals.size + 1; intervals.set(id, callback); return id; }, clearInterval: id => intervals.delete(id) };
const device = { id: "device-1", name: "Saved PC", fingerprint: "FP-1", createdAt: "2026-11-16T10:00:00Z" };
let bound = scenario !== "bind", session = ["pause", "resume", "delete", "write-error", "refresh-error", "days"].includes(scenario)
    ? { id: "session-1", deviceId: device.id, duration: scenario === "days" ? "1.01:00:00" : "01:00:00", status: 0, statusChangedAt: new Date().toISOString() } : null;
if (["pause", "write-error", "refresh-error"].includes(scenario)) session.status = 1;
let failRead = scenario === "read-error", release;
const pending = new Promise(resolve => { release = resolve; }), requests = [], warnings = [], failures = [];
const originalWarn = console.warn;
console.warn = (...messages) => { warnings.push(messages.join(" ")); };
globalThis.fetch = async request => {
    const url = new URL(request.url); requests.push({ url, method: request.method });
    assert.equal(request.headers.get("Authorization"), "Bearer diagnostics-token");
    if (request.method !== "GET") {
        if (scenario === "duplicate") await pending;
        if (scenario === "write-error") return Response.json({ message: "Database secret details" }, { status: 409 });
        if (url.pathname === "/Client/Register") { assert.equal(url.searchParams.get("fingerprint"), "FP-1"); bound = true; }
        else if (url.pathname === "/Device/Delete") { assert.equal(url.searchParams.get("id"), device.id); bound = false; }
        else if (url.pathname === "/Session/Start") {
            assert.equal(url.searchParams.get("deviceId"), device.id); assert.equal(url.searchParams.has("userId"), false);
            session = { id: "session-1", deviceId: device.id, duration: url.searchParams.get("duration"), status: 1, statusChangedAt: new Date().toISOString() };
        } else {
            assert.equal(url.searchParams.get("id"), "session-1");
            if (url.pathname === "/Session/Pause") session.status = 0;
            else if (url.pathname === "/Session/Resume") session.status = 1;
            else if (url.pathname === "/Session/Delete") session = null;
            else assert.fail(`Unexpected mutation ${url.pathname}`);
        }
        if (scenario === "refresh-error") failRead = true;
        return new Response(null, { status: 204 });
    }
    if (failRead && url.pathname === "/Session/Index") return new Response(null, { status: 503 });
    if (scenario === "invalid-page" && url.pathname === "/Session/Index")
        return Response.json({ items: [], pages: -1, total: 0 });
    const page = Number(url.searchParams.get("page") || 1);
    const paged = items => Response.json({ items, pages: scenario === "pages" && ["/Device/Index", "/Session/Index"].includes(url.pathname) ? 2 : 1, total: items.length });
    if (url.pathname === "/Admin/Index") return Response.json(scenario === "without-admin" ? [] : [{ locationId: "club-1" }]);
    if (url.pathname === "/Organization/Index") return paged([{ id: "org-1", name: "Org" }]);
    if (url.pathname === "/Cluster/Index") return paged([{ id: "cluster-1", name: "Cluster" }]);
    if (url.pathname === "/Location/Index") return paged([{ id: "club-1", name: "Club" }]);
    if (url.pathname === "/Device/Index") return paged(bound ? [{ ...device, id: page === 2 ? "device-last" : device.id, name: page === 2 ? "Last page PC" : device.name }] : []);
    if (url.pathname === "/Session/Index") return paged(page === 2 ? [{ id: "last-session", deviceId: "device-last", status: 0, duration: "00:40:00" }] : session ? [session] : []);
    if (url.pathname === "/Client/Index") return Response.json(["devices", "pages", "without-admin"].includes(scenario) ? [] : [{ clientName: "Online PC", fingerprint: "FP-1", locationName: "Club", device: bound ? device : null }]);
    assert.fail(`Unexpected request ${url.pathname}`);
};
const bundle = await rolldown({ input: "diagnostics-entry", platform: "node", external: ["vue", "vue-i18n", "pinia", "@pinia/colada"],
    resolve: { alias: { "@": path.join(root, "src") } }, plugins: [{ name: "diagnostics-entry",
        resolveId: id => id === "diagnostics-entry" ? id : undefined,
        load: id => id === "diagnostics-entry" ? `export {default as Page} from '@/pages/test.vue'; export { configureCentralClient } from '@/../tests/central-client-test'; export { deviceOperationsI18n as i18n } from '@/plugins/deviceOperationsI18n';` : undefined,
        transform(code, id) {
            if (!id.endsWith(".vue")) return;
            const compiled = compileScript(parse(code, { filename: id }).descriptor, { id: "diagnostics", inlineTemplate: true }).content;
            return code.includes('from "vue"') ? compiled : 'import {ref, reactive, computed, onMounted, onBeforeUnmount} from "vue";\n' + compiled;
        },
    }] });
const { output } = await bundle.generate({ format: "esm", paths: id => import.meta.resolve(id) }); await bundle.close();
const c = await import(`data:text/javascript;base64,${Buffer.from(output[0].code).toString("base64")}`); c.configureCentralClient("http://central.test");
const node = (type, text = "") => ({ type, text, props: {}, children: [], parent: null });
const renderer = createRenderer({ createElement: node, createText: text => node("text", text), createComment: text => node("comment", text),
    setText: (n, text) => { n.text = text; }, setElementText: (n, text) => { n.text = text; n.children = []; },
    parentNode: n => n.parent, nextSibling: n => n.parent?.children[n.parent.children.indexOf(n) + 1] ?? null,
    patchProp: (n, key, old, value) => { n.props[key] = value; },
    insert(n, parent, anchor = null) { if (n.parent) n.parent.children.splice(n.parent.children.indexOf(n), 1); n.parent = parent; const i = anchor ? parent.children.indexOf(anchor) : -1; parent.children.splice(i < 0 ? parent.children.length : i, 0, n); },
    remove(n) { if (n.parent) n.parent.children.splice(n.parent.children.indexOf(n), 1); } });
const app = renderer.createApp(c.Page), pinia = createPinia(); app.use(pinia); app.use(c.i18n);
app.use(PiniaColada, { queryOptions: { gcTime: 0 }, mutationOptions: { gcTime: 0 } });
app.config.warnHandler = message => warnings.push(message); app.config.errorHandler = error => failures.push(error);
app.component("ConnectionStatus", { render: () => null });
for (const name of ["VContainer", "VBtn", "VRow", "VCol", "VCard", "VCardItem", "VCardTitle", "VCardText", "VCardActions", "VIcon", "VDivider", "VSheet", "VSpacer", "VTextField", "VAlert", "VSnackbar"]) {
    app.component(name, { setup: (_, { attrs, slots }) => () => h(name, attrs, [attrs.label, ...Object.values(slots).flatMap(slot => slot?.())]) });
}
app.component("VDialog", { setup: (_, { attrs, slots }) => () => (attrs.modelValue ?? attrs["model-value"]) ? h("VDialog", attrs, slots.default?.()) : null });
const container = node("root"), all = n => [n, ...n.children.flatMap(all)], find = predicate => all(container).filter(predicate), text = n => all(n).filter(n => n.type !== "comment").map(n => n.text).join("");
const settle = async () => { for (let i = 0; i < 35; i++) { await nextTick(); await new Promise(setImmediate); } };
const writes = () => requests.filter(r => r.method !== "GET");
const button = label => find(n => n.type === "VBtn" && text(n).trim() === label).at(-1);
const click = async label => { const b = button(label); assert.ok(b, `Missing button ${label}`); assert.ok(!b.props.disabled, `Disabled button ${label}`); await b.props.onClick(); await settle(); };
try {
    app.mount(container); await settle();
    if (["devices", "without-admin"].includes(scenario)) assert.ok(text(container).includes("Saved PC"), "SDK data.items must render saved devices even without Admin");
    else if (scenario === "pages") { assert.ok(text(container).includes("Last page PC")); assert.ok(requests.some(r => r.url.pathname === "/Session/Index" && r.url.searchParams.get("page") === "2")); }
    else if (["read-error", "invalid-page"].includes(scenario)) {
        assert.ok(text(container).includes("Не удалось загрузить тестовые данные"));
        assert.ok(!button("Новая сессия") || button("Новая сессия").props.disabled);
    }
    else if (scenario === "days") assert.ok(text(container).includes("1.01:00:00"), "Day part must not be interpreted as decimal hours");
    else if (["start", "start-days", "invalid", "duplicate"].includes(scenario)) {
        await click("Новая сессия"); const field = find(n => n.type === "VTextField")[0]; assert.ok(field);
        if (scenario === "invalid") {
            for (const value of ["", "0", "-1", "1.5", "15372286729"]) { field.props["onUpdate:modelValue"](value); await nextTick(); await click("Запустить"); }
            assert.equal(writes().length, 0); assert.ok(find(n => n.type === "VAlert").length);
        } else if (scenario === "duplicate") {
            const start = button("Запустить"); const first = start.props.onClick(); const second = start.props.onClick(); await settle();
            assert.equal(writes().length, 1); release(); await Promise.all([first, second]); await settle();
        } else { field.props["onUpdate:modelValue"](scenario === "start-days" ? "1500" : "60"); await nextTick(); await click("Запустить");
            assert.equal(writes().length, 1); assert.equal(writes()[0].url.searchParams.get("duration"), scenario === "start-days" ? "1.01:00:00" : "01:00:00"); assert.ok(button("Пауза")); }
    } else {
        const label = ({ bind: "Привязать", unbind: "Отвязать", pause: "Пауза", resume: "Продолжить", delete: "Удалить сессию", "write-error": "Пауза", "refresh-error": "Пауза" })[scenario];
        await click(label); if (scenario === "bind") await click("Привязать");
        assert.equal(writes().length, 1, "Mutations must work from event handlers without creating composables there");
        if (["write-error", "refresh-error"].includes(scenario)) { assert.ok(find(n => n.type === "VAlert").length); assert.ok(!text(container).includes("Database secret details")); }
        else if (scenario === "bind") assert.ok(button("Отвязать"));
        else if (scenario === "unbind") assert.ok(button("Привязать"));
        else if (scenario === "pause") assert.ok(button("Продолжить"));
        else if (scenario === "resume") assert.ok(button("Пауза"));
        else if (scenario === "delete") assert.ok(button("Новая сессия"));
    }
    assert.equal(failures.length, 0, failures.map(e => e.message).join("\n"));
    assert.ok(!warnings.some(w => /inject|scope|setup/i.test(w)), warnings.join("\n"));
} finally { release(); app.unmount(); disposePinia(pinia); console.warn = originalWarn; }
assert.equal(intervals.size, 0, "Polling timers must be cleared on unmount");
console.log(`PASS diagnostics_${scenario}`);

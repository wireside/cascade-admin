import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { parse, compileScript } from "@vue/compiler-sfc";
import { createSSRApp, h, markRaw, nextTick } from "vue";
import { onClickOutside as observeOutsideClicks, onKeyStroke as observeKeyStrokes } from "@vueuse/core";
import { renderToString } from "@vue/server-renderer";
import { rolldown } from "rolldown";
import { checkVuetifyStylesRestart } from "./vuetify-styles.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const { createMemoryHistory, createRouter } = createRequire(import.meta.url)("vue-router");
let fetchHandler = async () => { throw new Error("Unexpected real network request in autonomous test"); };
globalThis.fetch = (...args) => fetchHandler(...args);
const bundle = await rolldown({
	input: "tariff-test-entry",
	platform: "node",
	external: ["vue", "vue-router"],
	resolve: { alias: { "@": path.join(root, "src") } },
	plugins: [{
		name: "tariff-test-entry",
		resolveId: (id) => id === "@vueuse/core" ? "tariff-outside-hook" : ["tariff-test-entry", "tariff-outside-hook"].includes(id) ? id : undefined,
		load: (id) => id === "tariff-outside-hook"
			? `export const outsideHooks = []; export const keyHooks = [];
				export function onClickOutside(target, handler, options) { outsideHooks.push({ target, handler, options }); }
				export function onKeyStroke(key, handler, options) { keyHooks.push({ key, handler, options }); }
				export function useTimeoutPoll() {}`
			: id === "tariff-test-entry"
			? 'export { createTariffCatalogModel } from "@/composables/useTariffCatalog"; export { createTariffEditorModel } from "@/composables/useTariffEditor"; export { default as TariffEditor } from "@/components/rates/RatesTariffEditor.vue"; export { default as TariffsPanel } from "@/components/rates/RatesTariffsPanel.vue"; export { default as TariffRestriction } from "@/components/rates/RatesTariffRestriction.vue"; export { formatTariffDuration } from "@/helpers/tariffDuration"; export { deviceOperationsI18n as i18n } from "@/plugins/deviceOperationsI18n"; export { client } from "@/client/client.gen"; export { outsideHooks, keyHooks } from "tariff-outside-hook";'
			: undefined,
		transform: (code, id) => id.endsWith(".vue")
			? compileScript(parse(code, { filename: id }).descriptor, { id: "tariff-editor-test", inlineTemplate: true }).content
			: undefined,
	}],
});
const { output } = await bundle.generate({ format: "cjs" });
await bundle.close();
const compiled = { exports: {} };
new Function("require", "module", "exports", output[0].code)(createRequire(import.meta.url), compiled, compiled.exports);
const { createTariffCatalogModel, createTariffEditorModel } = compiled.exports;
compiled.exports.i18n.global.locale.value = "ru";
compiled.exports.client.setConfig({ baseUrl: "http://central.test" });

const calls = [];
const tariffs = [
	{ id: "first", organizationId: "org", name: "First", duration: "00:45:00", price: 150 },
	{ id: "second", organizationId: "org", name: "Second", duration: "02:00:00", price: 300 },
];
let saved = { enabled: false, weekdays: [] };
const api = {
	getOrganizations: async () => ({ items: [{ id: "org", name: "Test organization" }], pages: 1 }),
	getTariffs: async (org, page) => {
		calls.push({ action: "catalog", org, page });
		return { items: tariffs, total: 2, pages: 1 };
	},
	getSchedule: async (id) => {
		calls.push({ action: "schedule", id });
		return structuredClone(saved);
	},
	saveSchedule: async (id, body) => {
		calls.push({ action: "save", id, body });
		saved = structuredClone(body);
		return structuredClone(saved);
	},
};
const model = createTariffCatalogModel(api);
const state = model.state;
const loaded = () => model.loadCatalog("org", 1);
const defer = () => {
	let resolve, reject;
	const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
	return { promise, resolve, reject };
};

const scope = {
	clusters: [{ id: "cluster", organizationId: "org", name: "Cluster" }],
	locations: [{ id: "location", clusterId: "cluster", name: "Club" }],
	zones: [{ id: "zone", locationId: "location", name: "Zone" }],
	devices: [{ id: "device", locationId: "location", zoneId: "zone", name: "PC" }],
};
const managementApi = {
	...api,
	getTariff: async (id) => { calls.push({ action: "detail", id }); return structuredClone(tariffs.find(tariff => tariff.id === id)); },
	getScope: async () => structuredClone(scope),
	createTariff: async (body) => { calls.push({ action: "create", body }); return { id: "new", ...body }; },
	updateTariff: async (id, body) => { calls.push({ action: "update", id, body }); return { id, ...body }; },
	deleteTariff: async (id) => { calls.push({ action: "delete", id }); },
};
const validForm = { name: "  New tariff  ", organizationId: "org", price: "150", duration: "00:45:00" };
const dialogHandlers = [];
const durationFields = [];

async function renderEditor(editor) {
	const app = createSSRApp(compiled.exports.TariffEditor, { model: editor, organizations: [{ id: "org", name: "Org" }] });
	app.use(compiled.exports.i18n);
	const stub = { setup: (_, { attrs, slots }) => () => h("div", {}, [attrs.label, slots.default?.()]) };
	for (const name of ["VRow", "VCol", "VCard", "VCardText", "VCardActions", "VAlert", "VBtn", "VForm", "VSelect", "VProgressLinear", "VSpacer", "RatesWeekdaysFields"]) app.component(name, stub);
	app.component("VTextField", { setup: (_, { attrs }) => {
		if (attrs.label === "Длительность *") durationFields.push(attrs);
		return () => h("div", {}, attrs.label);
	} });
	app.component("VDialog", { props: ["modelValue"], setup: (props, { slots, attrs }) => {
		if (props.modelValue) dialogHandlers.push(attrs.onKeydown);
		return () => props.modelValue ? h("div", { role: "dialog" }, slots.default?.()) : null;
	} });
	return renderToString(app);
}

const scenarios = {
	async duration_editor_display() {
		const duration = "2.03:04:05.1234567";
		const editor = createTariffEditorModel({ ...managementApi, getTariff: async () => ({ ...tariffs[0], duration }) });
		await editor.open(tariffs[0]);
		await renderEditor(editor);
		const field = durationFields.at(-1);
		assert.equal(field.modelValue, "51:04");
		assert.equal(editor.dirty.value, false);
		field.onBlur();
		assert.equal(editor.dirty.value, false);
		editor.state.form.name = "Renamed";
		assert.equal((await editor.save()).id, "first");
		assert.equal(calls.find(call => call.action === "update").body.duration, duration);
	},
	async duration_editor_input() {
		for (const [input, display, duration] of [["40", "00:40", "00:40:00"], ["120", "02:00", "02:00:00"],
			["00:40", "00:40", "00:40:00"], ["02:00", "02:00", "02:00:00"], ["26:05", "26:05", "1.02:05:00"]]) {
			const editor = createTariffEditorModel(managementApi);
			await editor.open(null, "org");
			assert.equal(editor.durationInput.value, "");
			Object.assign(editor.state.form, validForm);
			await renderEditor(editor);
			const field = durationFields.at(-1);
			field["onUpdate:modelValue"](input);
			field.onBlur();
			assert.equal(editor.durationInput.value, display);
			assert.equal((await editor.save()).id, "new");
			assert.equal(calls.findLast(call => call.action === "create").body.duration, duration);
		}
		const editor = createTariffEditorModel(managementApi);
		await editor.open(tariffs[0]);
		editor.durationInput.value = "01:30";
		assert.equal((await editor.save()).id, "first");
		assert.equal(calls.findLast(call => call.action === "update").body.duration, "01:30:00");
	},
	async duration_editor_invalid() {
		for (const input of ["00:00", "02:60", "-01:00", "1:5", "15372286729:00"]) {
			const editor = createTariffEditorModel(managementApi);
			await editor.open(null, "org");
			Object.assign(editor.state.form, validForm);
			editor.durationInput.value = input;
			assert.equal(await editor.save(), null, input);
			assert.ok(editor.state.error);
		}
		assert.equal(calls.length, 0);
	},
	async duration_display() {
		for (const [value, expected] of [["00:40:00", "00:40"], ["02:00:00", "02:00"],
			["01:30:59.1234567", "01:30"], ["1.02:03:04", "26:03"], ["", "—"], [null, "—"]]) {
			assert.equal(compiled.exports.formatTariffDuration(value), expected);
		}
	},
	async catalog_restrictions() {
		let enabled = true;
		const reads = [];
		const catalog = createTariffCatalogModel({ ...api, getSchedule: async (id) => {
			reads.push(id);
			return { enabled: id === "first" && enabled, weekdays: [] };
		} });
		await catalog.loadCatalog("org");
		assert.deepEqual(reads, ["first", "second"]);
		assert.equal(catalog.state.restrictions.first.enabled, true);
		assert.equal(catalog.state.restrictions.second.enabled, false);
		enabled = false;
		await catalog.loadCatalog();
		assert.equal(catalog.state.restrictions.first.enabled, false);
		assert.equal(catalog.state.organizationId, "org");
		assert.equal(calls.some(call => ["save", "update", "create"].includes(call.action)), false);
	},
	async catalog_restriction_failure() {
		const catalog = createTariffCatalogModel({ ...api, getSchedule: async (id) => {
			if (id === "first") throw new TypeError("Failed to fetch");
			return { enabled: true, weekdays: [1] };
		} });
		await catalog.loadCatalog();
		assert.equal(catalog.state.tariffs.length, 2);
		assert.equal(catalog.state.catalogError, "");
		assert.equal(catalog.state.restrictions.first.enabled, null);
		assert.match(catalog.state.restrictions.first.error, /Не удалось связаться/);
		assert.equal(catalog.state.restrictions.second.enabled, true);
	},
	async catalog_stale_restrictions() {
		const pending = defer();
		let reads = 0;
		const catalog = createTariffCatalogModel({ ...api, getTariffs: async () => ({ items: [tariffs[0]], total: 1, pages: 1 }),
			getSchedule: async () => ++reads === 1 ? pending.promise : { enabled: false, weekdays: [] } });
		const old = catalog.loadCatalog("old");
		await nextTick();
		assert.equal(reads, 1);
		await catalog.loadCatalog("new");
		assert.equal(catalog.state.restrictions.first.enabled, false);
		pending.resolve({ enabled: true, weekdays: [1] });
		await old;
		assert.equal(catalog.state.restrictions.first.enabled, false);
		assert.equal(catalog.state.organizationId, "new");
	},
	async restriction_switch_rendering() {
		for (const enabled of [true, false, null]) {
			const switches = [];
			const app = createSSRApp(compiled.exports.TariffRestriction, { restriction: { enabled, error: "Read failed" }, name: "Test" });
			app.use(compiled.exports.i18n);
			app.component("VSwitch", { props: { modelValue: Boolean, disabled: Boolean }, setup: (props, { attrs }) => {
				switches.push({ ...props, update: attrs["onUpdate:modelValue"] });
				return () => h("input", { type: "checkbox", checked: props.modelValue, disabled: props.disabled });
			} });
			const html = await renderToString(app);
			if (enabled === null) {
				assert.equal(switches.length, 0);
				assert.match(html, /Нет данных/);
				assert.match(html, /Read failed/);
			} else {
				assert.deepEqual(switches, [{ modelValue: enabled, disabled: true, update: undefined }]);
			}
		}
	},
	async catalog_filter_after_save() {
		for (const organizationId of ["", "org"]) {
			const requests = [];
			fetchHandler = async (request) => {
				const url = new URL(request.url);
				if (url.pathname === "/Tariff/Schedule") return Response.json({ enabled: false, weekdays: [] });
				assert.equal(url.pathname, "/Tariff/Index");
				requests.push(url);
				return Response.json({ items: tariffs, total: 2, pages: 1 });
			};
			const app = createSSRApp(compiled.exports.TariffsPanel);
			app.use(compiled.exports.i18n);
			const router = createRouter({ history: createMemoryHistory(), routes: [{ path: "/rates", component: { render: () => null } }] });
			app.use(router);
			await router.push("/rates");
			await router.isReady();
			const stub = { setup: (_, { slots }) => () => h("div", {}, slots.default?.()) };
			for (const name of ["VBtn", "VAlert", "VProgressLinear", "VTable"]) app.component(name, stub);
			let selectOrganization, afterChange;
			app.component("VSelect", { setup: (_, { attrs }) => {
				selectOrganization = attrs["onUpdate:modelValue"];
				return () => h("div");
			} });
			app.component("RatesTariffEditor", { props: ["model", "organizations"], setup: (_, { attrs }) => {
				afterChange = attrs.onChanged;
				return () => h("div");
			} });
			await renderToString(app);
			await selectOrganization(organizationId);
			for (const result of [{ id: "first", organizationId: "org" }, { id: "first", organizationId: "other" }, { id: "new", organizationId: "other" }]) {
				await afterChange(result);
				assert.equal(requests.at(-1).searchParams.get("organizationId") || "", organizationId,
					`Saving ${result.id} in ${result.organizationId} must preserve the selected organization filter`);
			}
		}
	},
	vuetify_styles_restart: checkVuetifyStylesRestart,
	async duration_minutes() {
		for (const [input, expected] of [["40", "00:40:00"], ["120", "02:00:00"], [" 005 ", "00:05:00"],
			["1440", "1.00:00:00"], ["1561", "1.02:01:00"]]) {
			const editor = createTariffEditorModel(managementApi);
			await editor.open(null, "org");
			Object.assign(editor.state.form, validForm, { duration: input });
			assert.equal((await editor.save()).id, "new");
			assert.equal(editor.state.form.duration, expected);
			assert.equal(calls.findLast(call => call.action === "create").body.duration, expected);
		}
		const editor = createTariffEditorModel(managementApi);
		await editor.open(tariffs[0]);
		editor.state.form.duration = "120";
		assert.equal((await editor.save()).id, "first");
		assert.equal(calls.findLast(call => call.action === "update").body.duration, "02:00:00");
	},
	async duration_field_blur() {
		const editor = createTariffEditorModel(managementApi);
		await editor.open(tariffs[0]);
		await renderEditor(editor);
		const field = durationFields.at(-1);
		assert.equal(typeof field.onBlur, "function");
		field["onUpdate:modelValue"]("40");
		assert.equal(editor.state.form.duration, "40");
		field.onBlur();
		assert.equal(editor.state.form.duration, "00:40:00");
		assert.equal(editor.dirty.value, true);
		field["onUpdate:modelValue"]("45");
		field.onBlur();
		assert.equal(editor.state.form.duration, "00:45:00");
		assert.equal(editor.dirty.value, false);
		assert.equal(calls.some(call => ["create", "update", "save"].includes(call.action)), false);
	},
	async duration_preserves_formatted() {
		for (const duration of ["00:40:00", "02:00:00", "1.02:03:04.1234567"]) {
			const editor = createTariffEditorModel(managementApi);
			await editor.open(null, "org");
			Object.assign(editor.state.form, validForm, { duration });
			editor.normalizeDuration();
			assert.equal(editor.state.form.duration, duration);
			assert.equal((await editor.save()).id, "new");
			assert.equal(calls.findLast(call => call.action === "create").body.duration, duration);
		}
	},
	async duration_invalid_minutes() {
		for (const duration of ["", "0", "-40", "1.5", "1,5", "NaN", "Infinity", "40 min", "15372286729", "9007199254740992"]) {
			const editor = createTariffEditorModel(managementApi);
			await editor.open(null, "org");
			Object.assign(editor.state.form, validForm, { duration });
			assert.equal(await editor.save(), null, duration);
			assert.ok(editor.state.error, duration);
			assert.equal(editor.state.open, true);
		}
		assert.equal(calls.length, 0);
	},
	async editor_escape() {
		const editor = createTariffEditorModel(managementApi);
		await editor.open(tariffs[0]);
		await renderEditor(editor);
		const hook = compiled.exports.keyHooks.at(-1);
		assert.ok(hook, "The editor must register a page-level Escape handler");
		const testWindow = new EventTarget();
		const stop = observeKeyStrokes(hook.key, hook.handler, { ...hook.options, target: testWindow });
		const press = (key) => {
			const event = new Event("keydown");
			Object.defineProperty(event, "key", { value: key });
			testWindow.dispatchEvent(event);
		};
		try {
			editor.state.form.name = "Unsaved";
			press("Enter");
			assert.equal(editor.state.open, true);
			editor.state.saving = true;
			press("Escape");
			assert.equal(editor.state.open, true);
			editor.state.saving = false;
			press("Escape");
			assert.equal(editor.state.open, false);
			await editor.open(tariffs[0]);
			assert.equal(editor.state.form.name, "First");
			editor.close();
			editor.askDelete(tariffs[0]);
			press("Escape");
			assert.equal(editor.state.deleteTarget.id, "first");
			assert.equal(editor.state.open, false);
		} finally {
			stop();
		}
		assert.equal(calls.some(call => ["create", "update", "save", "delete"].includes(call.action)), false);
	},
	async management_sdk_fresh_read_pages() {
		const pages = [];
		fetchHandler = async (request) => {
			const url = new URL(request.url);
			if (url.pathname === "/Tariff/Index") {
				assert.equal(request.cache, "no-store");
				const page = Number(url.searchParams.get("page"));
				pages.push(page);
				return Response.json({ items: page === 1 ? [tariffs[0]] : [tariffs[1]], pages: 2 });
			}
			return Response.json(url.pathname === "/Tariff/Schedule" ? saved : { items: [], pages: 0 });
		};
		const editor = createTariffEditorModel();
		await editor.open({ ...tariffs[1], name: "Stale" });
		assert.equal(editor.state.form.name, "Second");
		assert.deepEqual(pages, [1, 2]);
		await editor.open({ ...tariffs[1], id: "removed" });
		assert.equal(editor.state.ready, false);
		assert.match(editor.state.error, /Тариф не найден/);
		assert.equal(await editor.save(), null);
	},
	async delete_dialog_escape() {
		const editor = createTariffEditorModel(managementApi);
		editor.askDelete(tariffs[0]);
		await renderEditor(editor);
		const handler = dialogHandlers.at(-1);
		assert.equal(typeof handler, "function");
		const event = { key: "Escape", stopPropagation() {} };
		handler(event);
		assert.equal(editor.state.deleteTarget, null);
		editor.askDelete(tariffs[0]);
		editor.state.deleting = true;
		handler(event);
		assert.equal(editor.state.deleteTarget.id, "first");
		editor.state.deleting = false;
		handler(event);
		assert.equal(editor.state.deleteTarget, null);
		assert.equal(calls.length, 0);
	},
	async management_reopen_loads_fresh_tariff() {
		let reads = 0;
		const editor = createTariffEditorModel({ ...managementApi, getTariff: async (id) => {
			reads++;
			return { ...tariffs.find(tariff => tariff.id === id), name: `Fresh ${reads}`, price: reads * 100 };
		} });
		await editor.open(tariffs[0]);
		assert.equal(editor.state.form.name, "Fresh 1");
		editor.state.form.name = "Unsaved";
		await editor.open(tariffs[0]);
		assert.equal(editor.state.form.name, "Fresh 2");
		assert.equal(editor.state.form.price, 200);
		await editor.open(tariffs[1]);
		assert.equal(editor.state.id, "second");
		assert.equal(editor.state.form.name, "Fresh 3");
		assert.equal(editor.state.form.duration, "02:00:00");
		assert.equal(reads, 3);
	},
	async management_detail_failure() {
		let fail = true;
		const editor = createTariffEditorModel({ ...managementApi, getTariff: async (id) => {
			if (fail) throw new Error("Tariff read failed");
			return tariffs.find(tariff => tariff.id === id);
		} });
		await editor.open(tariffs[0]);
		assert.equal(editor.state.error, "Tariff read failed");
		assert.equal(editor.state.ready, false);
		assert.equal(await editor.save(), null);
		fail = false;
		await editor.open(tariffs[0]);
		assert.equal(editor.state.ready, true);
		assert.equal(editor.state.form.name, "First");
	},
	async management_stale_detail() {
		const pending = defer();
		const editor = createTariffEditorModel({ ...managementApi, getTariff: async (id) => id === "first" ? pending.promise : tariffs[1] });
		const first = editor.open(tariffs[0]);
		await editor.open(tariffs[1]);
		pending.resolve(tariffs[0]);
		await first;
		assert.equal(editor.state.id, "second");
		assert.equal(editor.state.form.name, "Second");
		assert.equal(editor.state.ready, true);
	},
	async management_delete_while_editor_open() {
		const editor = createTariffEditorModel(managementApi);
		await editor.open(tariffs[0]);
		editor.state.form.name = "Unsaved";
		editor.askDelete(tariffs[1]);
		assert.equal(editor.state.deleteTarget.id, "second");
		assert.equal(editor.state.open, false);
		assert.equal(calls.some(call => ["create", "update", "save", "delete"].includes(call.action)), false);
	},
	async outside_click_closes_editor() {
		const editor = createTariffEditorModel(managementApi);
		await editor.open(tariffs[0]);
		await renderEditor(editor);
		const hook = compiled.exports.outsideHooks.at(-1);
		assert.ok(hook, "The editor must register an outside-click handler");
		assert.ok(hook.options.ignore.includes("[data-tariff-editor-trigger]"));
		assert.ok(hook.options.ignore.includes(".tariff-editor-menu"));
		for (const selector of [".profile-menu__dropdown", ".language-select", ".language-select-menu"]) {
			assert.ok(hook.options.ignore.includes(selector), `Changing language must not dismiss the editor: ${selector}`);
		}
		const previousElement = globalThis.Element;
		class TestElement extends EventTarget {}
		globalThis.Element = TestElement;
		const card = markRaw(new TestElement());
		const trigger = new TestElement();
		const menu = new TestElement();
		const languageControls = [new TestElement(), new TestElement(), new TestElement()];
		const outside = new TestElement();
		const testWindow = new EventTarget();
		testWindow.document = { querySelectorAll: selector => selector === "[data-tariff-editor-trigger]" ? [trigger] : selector === ".tariff-editor-menu" ? [menu] : [".profile-menu__dropdown", ".language-select", ".language-select-menu"].includes(selector) ? [languageControls[[".profile-menu__dropdown", ".language-select", ".language-select-menu"].indexOf(selector)]] : [] };
		hook.target.value = card;
		const stop = observeOutsideClicks(hook.target, hook.handler, { ...hook.options, window: testWindow });
		async function click(target) {
			for (const name of ["pointerdown", "click"]) {
				const event = new Event(name);
				Object.defineProperty(event, "target", { value: target });
				event.composedPath = () => [target, testWindow];
				testWindow.dispatchEvent(event);
			}
			await new Promise(resolve => setTimeout(resolve, 0));
		}
		try {
			await nextTick();
			editor.state.form.name = "Unsaved";
			for (const target of [card, trigger, menu, ...languageControls]) {
				await click(target);
				assert.equal(editor.state.open, true);
			}
			editor.state.saving = true;
			await click(outside);
			assert.equal(editor.state.open, true);
			editor.state.saving = false;
			await click(outside);
			assert.equal(editor.state.open, false);
		} finally {
			stop();
			if (previousElement) globalThis.Element = previousElement;
			else delete globalThis.Element;
		}
		assert.equal(calls.some(call => ["create", "update", "save", "delete"].includes(call.action)), false);
	},
	async catalog_does_not_open_editor() {
		await loaded();
		assert.deepEqual(calls, [{ action: "catalog", org: "org", page: 1 },
			{ action: "schedule", id: "first" }, { action: "schedule", id: "second" }]);
		const editor = createTariffEditorModel(managementApi);
		assert.equal(editor.state.open, false);
		await editor.open(state.tariffs[0]);
		assert.equal(editor.state.open, true);
		assert.deepEqual(calls.at(-1), { action: "schedule", id: "first" });
	},
	async inline_editor_rendering() {
		const editor = createTariffEditorModel(managementApi);

		assert.doesNotMatch(await renderEditor(editor), /Название|Дни доступности/);
		await editor.open(tariffs[0]);
		const html = await renderEditor(editor);
		assert.match(html, /Название/);
		assert.match(html, /Дни доступности/);
		assert.doesNotMatch(html, /role="dialog"/);
		assert.equal((html.match(/<h3[^>]*>Дни доступности<\/h3>/g) || []).length, 1);
		editor.close();
		assert.doesNotMatch(await renderEditor(editor), /Название|Дни доступности/);
	},
	async management_create() {
		const editor = createTariffEditorModel(managementApi);
		await editor.open(null, "org");
		assert.equal(editor.state.form.duration, "");
		Object.assign(editor.state.form, validForm, { enabled: true, weekdays: [7, 6] });
		const result = await editor.save();
		assert.equal(result.id, "new");
		assert.equal(editor.state.open, false);
		assert.deepEqual(calls.find(call => call.action === "create").body, {
			organizationId: "org", clusterId: null, locationId: null, zoneId: null, deviceId: null,
			name: "New tariff", duration: "00:45:00", price: 150,
		});
		assert.deepEqual(calls.at(-1), { action: "save", id: "new", body: { enabled: true, weekdays: [6, 7] } });
	},
	async management_edit() {
		const editor = createTariffEditorModel(managementApi);
		await editor.open(tariffs[0]);
		Object.assign(editor.state.form, { name: "Edited", price: "300,50", duration: "01:30:00",
			clusterId: "cluster", locationId: "location", zoneId: "zone", deviceId: "device", enabled: true, weekdays: [1, 2] });
		const result = await editor.save();
		assert.equal(result.id, "first");
		assert.deepEqual(calls.find(call => call.action === "update").body, {
			organizationId: "org", clusterId: "cluster", locationId: "location", zoneId: "zone", deviceId: "device",
			name: "Edited", duration: "01:30:00", price: 300.5,
		});
		assert.deepEqual(calls.at(-1).body, { enabled: true, weekdays: [1, 2] });
	},
	async management_validation() {
		for (const invalid of [{ duration: "" }, { duration: "00:00:00" }, { duration: "-01:00:00" },
			{ duration: "00:60:00" }, { duration: "24:00:00" }, { duration: "999999999.00:00:00" },
			{ name: " " }, { name: "x".repeat(256) }, { organizationId: "" }, { price: "" }, { price: "-1" }, { price: "NaN" }]) {
			const editor = createTariffEditorModel(managementApi);
			await editor.open(null, "org");
			Object.assign(editor.state.form, validForm, invalid);
			assert.equal(await editor.save(), null, JSON.stringify(invalid));
			assert.ok(editor.state.error);
		}
		assert.equal(calls.length, 0);
	},
	async management_preserves_duration_and_schedule() {
		const original = { ...tariffs[0], duration: "2.03:04:05.1234567", price: 0 };
		const editor = createTariffEditorModel({ ...managementApi, getTariff: async () => original });
		await editor.open(tariffs[0]);
		editor.state.form.name = "Renamed";
		await editor.save();
		assert.equal(calls.find(call => call.action === "update").body.duration, "2.03:04:05.1234567");
		assert.equal(calls.filter(call => call.action === "save").length, 0);
	},
	async management_cancel() {
		const editor = createTariffEditorModel(managementApi);
		await editor.open(tariffs[0]);
		editor.state.form.name = "Unsaved";
		assert.equal(editor.close(), null);
		assert.equal(editor.state.open, false);
		assert.equal(calls.filter(call => ["save", "create", "update", "delete"].includes(call.action)).length, 0);
	},
	async management_partial_create_retry() {
		let attempts = 0;
		const editor = createTariffEditorModel({ ...managementApi, saveSchedule: async (id, body) => {
			if (++attempts === 1) throw new Error("Schedule failed");
			return { ...body };
		} });
		await editor.open(null, "org");
		Object.assign(editor.state.form, validForm, { enabled: true, weekdays: [6, 7] });
		assert.equal(await editor.save(), null);
		assert.equal(editor.state.id, "new");
		assert.equal(editor.state.open, true);
		assert.match(editor.state.error, /Основные поля.*сохранены/);
		assert.equal((await editor.save()).id, "new");
		assert.equal(calls.filter(call => call.action === "create").length, 1);
		assert.equal(calls.filter(call => call.action === "update").length, 0);
	},
	async management_update_failure() {
		const editor = createTariffEditorModel({ ...managementApi, updateTariff: async () => { throw new Error("Invalid scope"); } });
		await editor.open(tariffs[0]);
		editor.state.form.name = "Draft";
		editor.state.form.enabled = true;
		assert.equal(await editor.save(), null);
		assert.equal(editor.state.form.name, "Draft");
		assert.equal(editor.state.error, "Invalid scope");
		assert.equal(calls.filter(call => call.action === "save").length, 0);
	},
	async management_double_save() {
		const pending = defer();
		const editor = createTariffEditorModel({ ...managementApi, createTariff: async () => { calls.push("creating"); return pending.promise; } });
		await editor.open(null, "org");
		Object.assign(editor.state.form, validForm);
		const first = editor.save();
		assert.equal(await editor.save(), null);
		editor.close();
		assert.equal(editor.state.open, true);
		pending.resolve({ id: "new" });
		assert.equal((await first).id, "new");
		assert.equal(calls.filter(call => call === "creating").length, 1);
	},
	async management_scope_changes() {
		const original = { ...tariffs[0], clusterId: "cluster", locationId: "location", zoneId: "zone", deviceId: "device" };
		const editor = createTariffEditorModel({ ...managementApi, getTariff: async () => original });
		await editor.open(tariffs[0]);
		editor.changeCluster(null);
		assert.equal(editor.state.form.locationId, null);
		assert.equal(editor.state.form.zoneId, null);
		assert.equal(editor.state.form.deviceId, null);
		Object.assign(editor.state.form, { clusterId: "cluster", locationId: "location", zoneId: "zone", deviceId: "device" });
		await editor.changeOrganization("other");
		assert.equal(editor.state.form.clusterId, null);
		assert.equal(editor.state.form.deviceId, null);
		assert.equal(editor.state.form.name, "First");
	},
	async management_scope_validation() {
		const editor = createTariffEditorModel(managementApi);
		await editor.open(tariffs[0]);
		for (const key of ["clusterId", "locationId", "zoneId", "deviceId"]) {
			editor.state.form[key] = "foreign";
			assert.equal(await editor.save(), null);
			assert.ok(editor.state.error);
			editor.state.form[key] = null;
		}
		assert.equal(calls.filter(call => call.action === "update").length, 0);
	},
	async management_move_organization() {
		const editor = createTariffEditorModel({ ...managementApi, getTariff: async () => ({ ...tariffs[0], clusterId: "cluster", locationId: "location", zoneId: "zone", deviceId: "device" }), getScope: async (org) => org === "org" ? scope : { clusters: [], locations: [], zones: [], devices: [] } });
		await editor.open({ ...tariffs[0], clusterId: "cluster", locationId: "location", zoneId: "zone", deviceId: "device" });
		await editor.changeOrganization("other");
		assert.equal((await editor.save()).organizationId, "other");
		const request = calls.find(call => call.action === "update");
		assert.equal(request.id, "first");
		assert.deepEqual(request.body, { organizationId: "other", clusterId: null, locationId: null, zoneId: null,
			deviceId: null, name: "First", duration: "00:45:00", price: 150 });
		assert.equal(calls.filter(call => call.action === "save").length, 0);
	},
	async management_delete() {
		const editor = createTariffEditorModel(managementApi);
		editor.askDelete(tariffs[0]);
		assert.equal(calls.length, 0);
		editor.cancelDelete();
		assert.equal(editor.state.deleteTarget, null);
		assert.equal(calls.length, 0);
		editor.askDelete(tariffs[0]);
		assert.equal((await editor.remove()).id, "first");
		assert.deepEqual(calls, [{ action: "delete", id: "first" }]);
		assert.equal(editor.state.deleteTarget, null);
	},
	async management_delete_failure() {
		const editor = createTariffEditorModel({ ...managementApi, deleteTariff: async () => { throw new Error("Delete failed"); } });
		editor.askDelete(tariffs[0]);
		assert.equal(await editor.remove(), null);
		assert.equal(editor.state.deleteTarget.id, "first");
		assert.equal(editor.state.deleteError, "Delete failed");
	},
	async catalog() {
		await model.loadOrganizations();
		await loaded();
		assert.equal(state.organizations[0].name, "Test organization");
		assert.deepEqual(calls, [{ action: "catalog", org: "org", page: 1 },
			{ action: "schedule", id: "first" }, { action: "schedule", id: "second" }]);
		assert.equal(state.tariffs[1].duration, "02:00:00");
		assert.equal(model.busy.value, false);
	},
	async pagination() {
		api.getTariffs = async (org, page) => {
			calls.push({ action: "catalog", org, page });
			return { items: tariffs, total: 42, pages: 3 };
		};
		await model.loadCatalog("other", 3);
		assert.deepEqual(calls[0], { action: "catalog", org: "other", page: 3 });
		assert.equal(state.page, 3);
	},
	async delete_last_page() {
		api.getTariffs = async (org, page) => {
			calls.push({ action: "catalog", org, page });
			return { items: page > 1 ? [] : [tariffs[0]], total: 1, pages: 1 };
		};
		await model.loadCatalog("org", 2);
		assert.equal(state.page, 1);
		assert.equal(state.tariffs[0].id, "first");
		assert.deepEqual(calls.slice(0, 2).map(call => call.page), [2, 1]);
	},
	async management_stale_scope() {
		const pending = defer();
		const editor = createTariffEditorModel({ ...managementApi, getScope: async (org) => org === "old" ? pending.promise : scope });
		const old = editor.open(null, "old");
		await editor.changeOrganization("org");
		pending.resolve({ ...scope, clusters: [{ id: "old" }] });
		await old;
		assert.equal(editor.state.scope.clusters[0].id, "cluster");
		assert.equal(editor.state.form.organizationId, "org");
	},
	async management_partial_update_retry() {
		let attempts = 0;
		const editor = createTariffEditorModel({ ...managementApi, saveSchedule: async (id, body) => {
			if (++attempts === 1) throw new Error("Schedule failed");
			return body;
		} });
		await editor.open(tariffs[0]);
		Object.assign(editor.state.form, { name: "Updated", enabled: true, weekdays: [1] });
		assert.equal(await editor.save(), null);
		assert.equal((await editor.save()).id, "first");
		assert.equal(calls.filter(call => call.action === "update").length, 1);
		assert.equal(attempts, 2);
	},
	async management_sdk_lifecycle() {
		const requests = [];
		let storedTariff;
		fetchHandler = async (request) => {
			const url = new URL(request.url);
			const body = request.method === "POST" ? await request.json() : null;
			requests.push({ path: url.pathname, method: request.method, id: url.searchParams.get("id"), body });
			if (url.pathname === "/Cluster/Index") return Response.json({ items: [], pages: 0 });
			if (url.pathname === "/Tariff/Delete") return new Response(null, { status: 204 });
			if (url.pathname === "/Tariff/Index") return Response.json({ items: [storedTariff], pages: 1 });
			if (url.pathname === "/Tariff/Schedule") { if (body) saved = body; return Response.json(saved); }
			storedTariff = { id: "new", ...body };
			return Response.json(storedTariff);
		};
		const editor = createTariffEditorModel();
		await editor.open(null, "org");
		Object.assign(editor.state.form, validForm, { enabled: true, weekdays: [6, 7] });
		assert.equal((await editor.save()).id, "new");
		await editor.open({ id: "new", ...validForm });
		editor.state.form.price = "200";
		assert.equal((await editor.save()).id, "new");
		editor.askDelete({ id: "new", name: "New" });
		assert.equal((await editor.remove()).id, "new");
		const writes = requests.filter(request => request.method !== "GET");
		assert.deepEqual(writes.map(request => [request.method, request.path, request.id]), [
			["POST", "/Tariff/Create", null], ["POST", "/Tariff/Schedule", "new"],
			["POST", "/Tariff/Update", "new"], ["DELETE", "/Tariff/Delete", "new"],
		]);
		assert.equal(writes[0].body.duration, "00:45:00");
		assert.equal(writes[2].body.price, 200);
		assert.equal(writes[2].body.organizationId, "org");
		assert.equal(writes[2].body.deviceId, null);
	},
	async management_sdk_scope_pages() {
		const requests = [];
		fetchHandler = async (request) => {
			const url = new URL(request.url);
			requests.push(url);
			const key = url.pathname.split("/")[1].toLowerCase();
			const items = scope[`${key}s`];
			return Response.json({ items: url.searchParams.get("page") === "2" ? items : [], pages: 2 });
		};
		const editor = createTariffEditorModel();
		await editor.open(null, "org");
		assert.deepEqual(JSON.parse(JSON.stringify(editor.state.scope)), scope);
		assert.equal(requests.length, 8);
		assert.equal(requests[0].searchParams.get("organizationId"), "org");
		assert.equal(requests[2].searchParams.get("clusterId"), "cluster");
		assert.ok(requests.filter(url => ["/Zone/Index", "/Device/Index"].includes(url.pathname))
			.every(url => url.searchParams.get("locationId") === "location"));
	},
	async save_and_reload() {
		const editor = createTariffEditorModel(managementApi);
		await editor.open(tariffs[0]);
		Object.assign(editor.state.form, { enabled: true, weekdays: [7, 6] });
		assert.equal((await editor.save()).id, "first");
		assert.deepEqual(calls.at(-1), { action: "save", id: "first", body: { enabled: true, weekdays: [6, 7] } });
		assert.equal(calls.some(call => call.action === "update"), false);
		await editor.open(tariffs[0]);
		assert.equal(editor.state.form.enabled, true);
		assert.deepEqual([...editor.state.form.weekdays], [6, 7]);
		assert.equal(editor.state.form.duration, "00:45:00");
	},
	async empty_days() {
		const editor = createTariffEditorModel(managementApi);
		await editor.open(tariffs[0]);
		editor.state.form.enabled = true;
		assert.equal((await editor.save()).id, "first");
		assert.deepEqual(saved, { enabled: true, weekdays: [] });
	},
	async disable_preserves_days() {
		saved = { enabled: true, weekdays: [1, 2, 3, 4, 5] };
		const editor = createTariffEditorModel(managementApi);
		await editor.open(tariffs[0]);
		editor.state.form.enabled = false;
		await editor.save();
		assert.deepEqual(saved, { enabled: false, weekdays: [1, 2, 3, 4, 5] });
	},
	async close_discards_days() {
		const editor = createTariffEditorModel(managementApi);
		await editor.open(tariffs[0]);
		Object.assign(editor.state.form, { enabled: true, weekdays: [2] });
		assert.equal(editor.dirty.value, true);
		editor.close();
		await editor.open(tariffs[0]);
		assert.equal(editor.state.form.enabled, false);
		assert.deepEqual([...editor.state.form.weekdays], []);
		assert.equal(editor.dirty.value, false);
		assert.equal(calls.some(call => call.action === "save"), false);
	},
	async save_failure_and_retry() {
		let attempts = 0;
		const editor = createTariffEditorModel({ ...managementApi, saveSchedule: async (id, body) => {
			if (++attempts === 1) throw new Error("Validation failed");
			return api.saveSchedule(id, body);
		} });
		await editor.open(tariffs[0]);
		editor.state.form.enabled = true;
		assert.equal(await editor.save(), null);
		assert.equal(editor.state.form.enabled, true);
		assert.equal(editor.state.savedSchedule.enabled, false);
		assert.equal(editor.dirty.value, true);
		assert.equal(editor.state.error, "Validation failed");
		assert.equal((await editor.save()).id, "first");
	},
	async double_save() {
		const pending = defer();
		const editor = createTariffEditorModel({ ...managementApi, saveSchedule: async () => { calls.push("saving"); return pending.promise; } });
		await editor.open(tariffs[0]);
		editor.state.form.enabled = true;
		const first = editor.save();
		assert.equal(editor.state.saving, true);
		assert.equal(await editor.save(), null);
		assert.equal(calls.filter(call => call === "saving").length, 1);
		pending.resolve({ enabled: true, weekdays: [] });
		assert.equal((await first).id, "first");
	},
	async failed_read_is_not_editable() {
		let attempts = 0;
		const editor = createTariffEditorModel({ ...managementApi, getSchedule: async () => {
			if (++attempts === 1) throw new Error("Not found");
			return { enabled: true, weekdays: [1] };
		} });
		await editor.open(tariffs[0]);
		assert.equal(editor.state.ready, false);
		assert.equal(editor.state.error, "Not found");
		assert.equal(await editor.save(), null);
		await editor.reloadSchedule();
		assert.deepEqual([...editor.state.form.weekdays], [1]);
		assert.equal(editor.state.error, "");
	},
	async empty_catalog() {
		api.getTariffs = async () => ({ items: [], pages: 0, total: 0 });
		await loaded();
		assert.deepEqual([...state.tariffs], []);
		assert.equal(state.total, 0);
		assert.equal(calls.length, 0);
	},
	async network_failure_and_retry() {
		const getTariffs = api.getTariffs;
		api.getTariffs = async () => { throw new TypeError("Failed to fetch"); };
		await loaded();
		assert.match(state.catalogError, /Central/);
		assert.equal(state.loadingCatalog, false);
		api.getTariffs = getTariffs;
		await loaded();
		assert.equal(state.catalogError, "");
		assert.equal(state.tariffs[0].id, "first");
	},
	async stale_catalog() {
		const pending = defer();
		api.getTariffs = async (org) => org === "old" ? pending.promise : { items: [tariffs[1]], pages: 1, total: 1 };
		const old = model.loadCatalog("old");
		await model.loadCatalog("new");
		pending.resolve({ items: [tariffs[0]], pages: 1, total: 1 });
		await old;
		assert.equal(state.organizationId, "new");
		assert.equal(state.tariffs[0].id, "second");
	},
	async stale_schedule() {
		const pending = defer();
		const editor = createTariffEditorModel({ ...managementApi, getSchedule: async (id) => id === "first" ? pending.promise : { enabled: true, weekdays: [7] } });
		const first = editor.open(tariffs[0]);
		await editor.open(tariffs[1]);
		pending.resolve({ enabled: false, weekdays: [] });
		await first;
		assert.equal(editor.state.id, "second");
		assert.equal(editor.state.form.enabled, true);
		assert.deepEqual([...editor.state.form.weekdays], [7]);
	},
	async disposed_requests() {
		const pending = defer();
		api.getTariffs = async () => pending.promise;
		const request = loaded();
		model.dispose();
		pending.resolve({ items: tariffs, pages: 1, total: 2 });
		await request;
		assert.deepEqual([...state.tariffs], []);
		assert.equal(calls.length, 0);
	},
	async all_organization_pages() {
		api.getOrganizations = async (page) => ({ items: [{ id: `org-${page}` }], pages: 2 });
		await model.loadOrganizations();
		assert.deepEqual(state.organizations.map((org) => org.id), ["org-1", "org-2"]);
	},
	async generated_sdk_contract() {
		const requests = [];
		fetchHandler = async (request) => {
			requests.push({ url: new URL(request.url), method: request.method, body: request.method === "POST" ? await request.json() : null });
			if (request.url.includes("/Cluster/Index")) return Response.json({ items: [], pages: 0 });
			return Response.json(request.url.includes("/Tariff/Schedule") ? { enabled: true, weekdays: [6, 7] } : { items: tariffs, pages: 2, total: 22 });
		};
		const catalog = createTariffCatalogModel();
		await catalog.loadCatalog("org", 2);
		assert.equal(requests.length, 3);
		assert.deepEqual(requests.slice(1).map(request => [request.method, request.url.pathname, request.url.searchParams.get("id")]),
			[["GET", "/Tariff/Schedule", "first"], ["GET", "/Tariff/Schedule", "second"]]);
		assert.equal(requests[0].url.pathname, "/Tariff/Index");
		assert.equal(requests[0].url.searchParams.get("organizationId"), "org");
		assert.equal(requests[0].url.searchParams.get("page"), "2");
		const editor = createTariffEditorModel();
		await editor.open(catalog.state.tariffs[1]);
		editor.state.form.enabled = false;
		assert.equal((await editor.save()).id, "second");
		const write = requests.find(request => request.method === "POST");
		assert.equal(write.url.searchParams.get("id"), "second");
		assert.deepEqual(write.body, { enabled: false, weekdays: [6, 7] });
		assert.equal(write.url.pathname, "/Tariff/Schedule");
		assert.equal(requests.length, 7);
	},
	async generated_sdk_validation_error() {
		fetchHandler = async (request) => request.method === "POST"
			? Response.json({ errors: { weekdays: ["Invalid weekday."] } }, { status: 400 })
			: Response.json(request.url.includes("Schedule") ? { enabled: false, weekdays: [] } : request.url.includes("Tariff/Index") ? { items: tariffs, pages: 1 } : { items: [], pages: 0 });
		const editor = createTariffEditorModel();
		await editor.open(tariffs[0]);
		editor.state.form.enabled = true;
		assert.equal(await editor.save(), null);
		assert.equal(editor.state.error, "Invalid weekday.");
		assert.equal(editor.dirty.value, true);
		assert.equal(editor.state.savedSchedule.enabled, false);
	},
	async generated_sdk_missing_tariff() {
		fetchHandler = async (request) => request.url.includes("Schedule")
			? new Response(null, { status: 404 }) : Response.json(request.url.includes("Tariff/Index") ? { items: tariffs, pages: 1 } : { items: [], pages: 0 });
		const editor = createTariffEditorModel();
		await editor.open(tariffs[0]);
		assert.match(editor.state.error, /Тариф не найден/);
		assert.equal(editor.state.ready, false);
		assert.equal(await editor.save(), null);
	},
	async generated_sdk_network_error() {
		fetchHandler = async () => { throw new TypeError("Failed to fetch"); };
		const actual = createTariffCatalogModel();
		await actual.loadCatalog();
		assert.match(actual.state.catalogError, /Не удалось связаться с Central/);
		assert.equal(actual.state.loadingCatalog, false);
	},
};

const name = process.argv[2];
assert.ok(scenarios[name], `Unknown scenario: ${name}`);
await scenarios[name]();
console.log(`PASS ${name}`);

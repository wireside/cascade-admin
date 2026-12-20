import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { rolldown } from "rolldown";
import { parse, compileScript } from "@vue/compiler-sfc";
import { transformVueSFC } from "@vue-macros/reactivity-transform/api";
import { createRenderer, h, nextTick, ref, computed, onMounted } from "vue";
import { createPinia } from "pinia";
import { createMemoryHistory, createRouter } from "vue-router";

const scenario = process.argv[2];
assert.ok(["en", "ru", "switch", "validation", "errors", "partial-save", "calendar", "http-errors", "reserve"].includes(scenario));
globalThis.localStorage = { getItem: key => key === "app-language" ? "en" : null };
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const names = ["RatesTariffsPanel", "RatesTariffEditor", "RatesTariffRestriction", "RatesWeekdaysFields", "RatesDayTypeRow", "RatesMonthCalendar", "RatesDayTypesPanel", "RatesYearCalendar", "RatesToolbar"];
const bundle = await rolldown({
	input: "tariff-localization-entry", platform: "node", external: ["vue", "vue-i18n", "pinia", "vue-router"],
	resolve: { alias: { "@": path.join(root, "src") } },
	plugins: [{
		name: "tariff-localization-test",
		resolveId: id => ["tariff-localization-entry", "@vueuse/core"].includes(id) ? id : undefined,
		load(id) {
			if (id === "@vueuse/core") return `export function onClickOutside() {} export function onKeyStroke() {}
				export function useTimeoutPoll(callback) { globalThis.refreshTariffsOnTick = callback; }`;
			if (id === "tariff-localization-entry") return `
				export { deviceOperationsI18n as i18n } from "@/plugins/deviceOperationsI18n";
				export { createTariffEditorModel } from "@/composables/useTariffEditor";
				export { createTariffCatalogModel } from "@/composables/useTariffCatalog";
				export { client } from "@/client/client.gen";
				export { useDayTypesStore } from "@/store/dayTypes";
				export { default as RatesPage } from "@/pages/rates/index.vue";
				export { default as RatesDaysToggle } from "@/components/toggles/RatesDaysToggle.vue";
				${names.map(name => `export { default as ${name} } from "@/components/rates/${name}.vue";`).join("\n")}
			`;
		},
		transform(code, id) {
			if (scenario === "reserve" && id.endsWith("offlineAdmin.js")) {
				return code.replace("import.meta.env?.VITE_OFFLINE_ADMIN_URL", JSON.stringify("http://127.0.0.1:5246"));
			}
			if (!id.endsWith(".vue")) return;
			const source = transformVueSFC(code, id)?.code ?? code;
			return compileScript(parse(source, { filename: id }).descriptor, { id: "tariff-localization", inlineTemplate: true }).content;
		},
	}],
});
const { output } = await bundle.generate({ format: "esm", paths: id => import.meta.resolve(id) });
await bundle.close();
const c = await import(`data:text/javascript;base64,${Buffer.from(output[0].code).toString("base64")}`);
const { i18n } = c;
const locale = async value => { i18n.global.locale.value = value; await nextTick(); };
const node = (type, text = "") => ({ type, text, props: {}, children: [], parent: null });
const renderer = createRenderer({
	createElement: node, createText: text => node("text", text), createComment: text => node("comment", text),
	setText: (target, text) => { target.text = text; }, setElementText: (target, text) => { target.text = text; target.children = []; },
	parentNode: target => target.parent, nextSibling: target => target.parent?.children[target.parent.children.indexOf(target) + 1] ?? null,
	patchProp: (target, key, previous, value) => { target.props[key] = value; },
	insert(target, parent, anchor = null) {
		if (target.parent) target.parent.children.splice(target.parent.children.indexOf(target), 1);
		target.parent = parent;
		const index = anchor ? parent.children.indexOf(anchor) : -1;
		parent.children.splice(index < 0 ? parent.children.length : index, 0, target);
	},
	remove(target) { if (target.parent) target.parent.children.splice(target.parent.children.indexOf(target), 1); },
});
const all = (target, predicate) => [...(predicate(target) ? [target] : []), ...target.children.flatMap(child => all(child, predicate))];
const tariff = { id: "tariff", name: "Мой тариф", organizationId: "org", price: 1234.5, duration: "01:30:00" };
const api = {
	getTariff: async () => ({ ...tariff }), getScope: async () => ({ clusters: [], locations: [], zones: [], devices: [] }),
	getSchedule: async () => ({ enabled: true, weekdays: [1, 7] }),
};
const editor = c.createTariffEditorModel(api);
const apps = [];
function mount(component, props = {}, router = null) {
	const app = renderer.createApp(component, props);
	app.use(i18n); app.use(createPinia());
	if (router) app.use(router);
	for (const name of [...names, "RatesDaysToggle"]) app.component(name, c[name]);
	for (const name of ["VBtn", "VAlert", "VSelect", "VTextField", "VSwitch", "VForm", "VRow", "VCol", "VCard", "VCardText", "VCardActions", "VProgressLinear", "VSpacer", "VTable", "VSheet", "VIcon", "SBadge", "VBtnToggle", "VSkeletonLoader"]) {
		app.component(name, { inheritAttrs: false, setup: (_, { attrs, slots }) => () => h(name, attrs, [attrs.label, attrs.title, slots.default?.()]) });
	}
	app.component("VDialog", { props: ["modelValue"], setup: (props, { slots }) => () => props.modelValue ? h("dialog", {}, slots.default?.()) : null });
	const container = node("root"); app.mount(container); apps.push(app);
	return { container, text: () => all(container, n => n.type !== "comment").map(n => n.text).join(" "),
		find: predicate => all(container, predicate) };
}
// The project auto-imports these Vue APIs in production.
Object.assign(globalThis, { ref, computed, onMounted, nextTick });
const requests = [];
c.client.setConfig({ baseUrl: "http://central.test" });
let responseStatus = 200, responseBody;
globalThis.fetch = async request => {
	const url = new URL(request.url); requests.push(url);
	if (responseStatus !== 200) return Response.json(responseBody, { status: responseStatus });
	return Response.json(url.pathname === "/Organization/Index" ? { items: [{ id: "org", name: "Моя организация" }], pages: 1 }
		: url.pathname === "/Tariff/Schedule" ? { enabled: true, weekdays: [1, 7] } : { items: [tariff], total: 1, pages: 1 });
};
try {
	await locale("en");
	if (["en", "ru", "switch"].includes(scenario)) {
		await locale(scenario === "ru" ? "ru" : "en");
		const router = createRouter({ history: createMemoryHistory(), routes: [{ path: "/rates", component: c.RatesTariffsPanel }] });
		await router.push("/rates?organizationId=org"); await router.isReady();
		const view = mount(c.RatesTariffsPanel, {}, router);
		for (let i = 0; i < 40; i++) await new Promise(resolve => setTimeout(resolve, 5));
		const check = ru => {
			for (const caption of ru ? ["Обновить список", "Название", "Ограничение", "Редактировать", "Удалить", "Всего тарифов: 1", "Страница 1 из 1"]
				: ["Refresh list", "Name", "Restriction", "Edit", "Delete", "Total tariffs: 1", "Page 1 of 1"]) assert.ok(view.text().includes(caption), `Missing: ${caption}`);
			assert.ok(view.text().includes("Мой тариф")); assert.ok(view.text().includes("Моя организация"));
			assert.ok(view.text().includes(ru ? "1 234,5" : "1,234.5"));
		};
		check(scenario === "ru");
		const edit = view.find(n => n.props["aria-label"] === (scenario === "ru" ? "Редактировать тариф: Мой тариф" : "Edit tariff: Мой тариф"))[0];
		assert.ok(edit); await edit.props.onClick(); await nextTick();
		assert.ok(view.text().includes(scenario === "ru" ? "Сохранить тариф" : "Save tariff"));
		const field = view.find(n => n.type === "VTextField" && n.props.maxlength === "255")[0];
		field.props["onUpdate:modelValue"]("Draft stays"); await nextTick();
		const count = requests.length;
		await locale(scenario === "ru" ? "en" : "ru");
		check(scenario !== "ru");
		assert.equal(field.props.modelValue, "Draft stays");
		assert.equal(view.find(n => n.type === "VSelect")[0].props["model-value"], "org");
		assert.equal(requests.length, count, "Language change must not reload data");
		assert.ok(view.find(n => n.props["aria-label"] === (scenario === "ru" ? "Monday" : "Понедельник") && n.props["aria-pressed"] === true).length);
		const deletion = mount(c.RatesTariffEditor, { model: editor, organizations: [] });
		editor.askDelete(tariff); await nextTick();
		assert.ok(deletion.text().includes(scenario === "ru" ? "Delete tariff?" : "Удалить тариф?"));
		assert.ok(deletion.text().includes("Мой тариф"));
		await locale(scenario === "ru" ? "ru" : "en");
		assert.ok(deletion.text().includes(scenario === "ru" ? "Отмена" : "Cancel"));
	}
	if (scenario === "validation") {
		await editor.open();
		for (const [patch, english, russian] of [
			[{}, "Select an organization.", "Выберите организацию."],
			[{ organizationId: "org" }, "Enter a name", "Введите название"],
			[{ name: "Draft" }, "Enter a price", "Введите стоимость"],
			[{ price: 10 }, "Enter a positive duration", "Введите положительную длительность"],
			[{ duration: "40", deviceId: "missing" }, "The selected scope is unavailable", "Выбранная область действия недоступна"],
		]) {
			await locale("en"); Object.assign(editor.state.form, patch); await editor.save();
			assert.ok(editor.state.error.includes(english), editor.state.error);
			await locale("ru"); assert.ok(editor.state.error.includes(russian), editor.state.error);
		}
	}
	if (scenario === "errors") {
		let calls = 0;
		const catalog = c.createTariffCatalogModel({ getTariffs: async () => { calls++; throw new TypeError("Failed to fetch"); },
			getOrganizations: async () => { throw new TypeError("Failed to fetch"); } });
		await catalog.loadCatalog("org"); assert.match(catalog.state.catalogError, /Unable to reach Central/);
		await locale("ru"); assert.match(catalog.state.catalogError, /Не удалось связаться с Central/);
		await locale("en"); assert.equal(calls, 1);
		await catalog.loadOrganizations(); assert.match(catalog.state.organizationError, /Unable to reach Central/);
		const restriction = c.createTariffCatalogModel({ getTariffs: async () => ({ items: [tariff], total: 1, pages: 1 }),
			getSchedule: async () => { throw new TypeError("Failed to fetch"); } });
		await restriction.loadCatalog(); assert.match(restriction.state.restrictions.tariff.error, /Unable to reach Central/);
		const scoped = c.createTariffEditorModel({ ...api, getScope: async () => { throw new Error("Organization.ParentRequired"); } });
		await scoped.open(tariff); assert.equal(scoped.state.scopeError, "Parent ID must not be empty.");
		const view = mount(c.RatesTariffEditor, { model: scoped, organizations: [] });
		await locale("ru");
		assert.match(catalog.state.organizationError, /Не удалось связаться/);
		assert.match(restriction.state.restrictions.tariff.error, /Не удалось связаться/);
		assert.equal(scoped.state.scopeError, i18n.global.t("Organization.ParentRequired"));
		assert.ok(view.text().includes(scoped.state.scopeError));
		await locale("en"); assert.ok(view.text().includes("Parent ID must not be empty."));
		const coded = c.createTariffEditorModel({ ...api, deleteTariff: async () => { throw new Error("Tariff.OtherUserSession"); } });
		coded.askDelete(tariff); await coded.remove(); assert.match(coded.state.deleteError, /Another user/);
		await locale("ru"); assert.match(coded.state.deleteError, /Другой пользователь|другого пользователя/);
	}
	if (scenario === "partial-save") {
		let creates = 0;
		const model = c.createTariffEditorModel({ ...api, createTariff: async () => { creates++; return tariff; }, saveSchedule: async () => { throw new Error("Tariff.WeekdayInvalid"); } });
		await model.open(null, "org"); Object.assign(model.state.form, { name: "Draft", price: 10, duration: "40", enabled: true, weekdays: [1] });
		await model.save(); assert.match(model.state.error, /Tariff details were saved/); assert.match(model.state.error, /Weekday must/);
		await locale("ru"); assert.match(model.state.error, /Основные поля тарифа сохранены/); assert.match(model.state.error, /День недели/);
		await model.save(); assert.equal(creates, 1);
	}
	if (scenario === "http-errors") {
		for (const [status, body, english, russian] of [[404, {}, "Tariff not found", "Тариф не найден"], [503, {}, "Central returned error 503", "Central вернул ошибку 503"], [400, { errors: { weekdays: ["Tariff.WeekdayInvalid", "Tariff.WeekdaysRequired"] } }, "Weekday must", "День недели"]]) {
			responseStatus = status; responseBody = body;
			const model = c.createTariffEditorModel(); await locale("en"); await model.open(tariff);
			assert.ok(model.state.error.includes(english), model.state.error);
			await locale("ru"); assert.ok(model.state.error.includes(russian), model.state.error);
			if (status === 400) assert.ok(!model.state.error.includes("Tariff."));
		}
	}
	if (scenario === "calendar") {
		const router = createRouter({ history: createMemoryHistory(), routes: [{ path: "/rates", component: c.RatesPage }] });
		await router.push("/rates");
		const page = mount(c.RatesPage, {}, router);
		const toggle = () => page.find(n => n.type === "VBtnToggle")[0];
		assert.equal(toggle().props.modelValue, "calendar", "Opening /rates must select the day calendar");
		assert.ok(page.text().includes("Day calendar"), "The calendar tab and heading must be in English");
		assert.ok(page.text().includes("Tariffs"));
		assert.ok(page.text().includes("Day types"));
		await nextTick();
		await nextTick();
		assert.ok(page.text().includes("Weekends"));
		assert.equal(requests.length, 0, "Opening the calendar must not load the tariff catalog");

		const selectView = async (view) => {
			const navigation = new Promise(resolve => {
				const unsubscribe = router.afterEach(() => { unsubscribe(); resolve(); });
			});
			toggle().props["onUpdate:modelValue"](view);
			await navigation;
			await nextTick();
		};
		await selectView("rates");
		assert.equal(router.currentRoute.value.query.view, "rates");
		assert.equal(toggle().props.modelValue, "rates");
		assert.ok(page.text().includes("Add tariff"));
		await new Promise(setImmediate);
		assert.ok(page.text().includes(tariff.name), "The explicit tariff view must load the catalog");
		await router.push("/rates?view=calendar");
		assert.equal(toggle().props.modelValue, "calendar");
		await router.push("/rates?view=rates");
		assert.equal(toggle().props.modelValue, "rates", "An explicit catalog link must still open tariffs");
		await new Promise(setImmediate);
		await router.push("/rates");
		assert.equal(toggle().props.modelValue, "calendar");

		const view = mount(c.RatesMonthCalendar, { year: 2026, month: 0, showYearControls: true });
		const row = mount(c.RatesDayTypeRow, { dayType: { id: "custom", name: "Мой тип", color: "#ffffff", schedule: { weekdays: [1], dates: [] } }, daysCount: 7 });
		const toolbar = mount(c.RatesToolbar);
		assert.ok(view.text().includes("January")); assert.ok(view.text().includes("Mon"));
		assert.ok(view.find(n => n.props["aria-label"] === "January 1, 2026").length);
		assert.ok(view.find(n => n.props["aria-label"] === "Previous year").length);
		assert.ok(row.text().includes("Мой тип"));
		assert.ok(row.text().includes("Days: 7"));
		assert.ok(row.find(n => n.props["aria-label"] === "Remove Mon from day type “Мой тип”").length);
		assert.ok(toolbar.text().includes("Add type"));
		await locale("ru"); assert.ok(view.text().includes("Январь")); assert.ok(view.text().includes("Пн"));
		assert.equal(toggle().props.modelValue, "calendar");
		assert.ok(page.text().includes("Календарь дней"));
		assert.ok(page.text().includes("Типы дней"));
		assert.ok(page.text().includes("Выходные дни"));
		assert.ok(view.find(n => n.props["aria-label"] === "1 января 2026 г.").length);
		assert.ok(row.text().includes("Мой тип"));
		assert.ok(row.text().includes("Дней: 7"));
		assert.ok(toolbar.text().includes("Добавить тип"));
	}
	if (scenario === "reserve") {
		const cached = { organization: { id: tariff.organizationId, name: "Cached organization" },
			items: [{ tariff: { ...tariff, locationId: null }, enabled: true, weekdays: [1, 7], canEdit: true }] };
		const grant = { token: "test-grant", locationId: "club", userId: "operator", user: { id: "operator" },
			expiresAtUtc: new Date(Date.now() + 60_000).toISOString() };
		let currentGrant = grant;
		globalThis.sessionStorage = { getItem: () => JSON.stringify(currentGrant) };
		let loads = 0;
		let cacheStatus = 200;
		let centralDisconnected = false;
		const edits = [];
		const centralFetch = globalThis.fetch;
		globalThis.fetch = async (input, options) => {
			if (typeof input !== "string") {
				if (centralDisconnected) throw new TypeError("Failed to fetch");
				return centralFetch(input);
			}
			assert.equal(options.headers.Authorization, "Bearer test-grant");
			const url = new URL(input);
			if (url.pathname === "/OfflineSessions/UpdateTariff") {
				assert.equal(url.searchParams.get("id"), tariff.id);
				const body = JSON.parse(options.body);
				edits.push(body);
				cached.items[0].tariff.price = body.price;
				return new Response(null, { status: 204 });
			}
			assert.equal(input, "http://127.0.0.1:5246/OfflineSessions/Tariffs");
			loads++;
			if (cacheStatus !== 200) return new Response(null, { status: cacheStatus });
			return Response.json(cached);
		};
		const model = c.createTariffCatalogModel();
		responseStatus = 503;
		responseBody = {};
		await model.loadCatalog();
		assert.equal(model.state.catalogError, "");
		assert.equal(model.state.reserve, true);
		assert.equal(model.state.organizationId, "", "Reserve must preserve the Central organization filter");
		assert.equal(model.state.tariffs[0]?.id, tariff.id);
		assert.equal(model.state.restrictions[tariff.id]?.enabled, true);
		assert.equal(model.state.organizations[0]?.name, "Cached organization");
		assert.equal(loads, 1);
		const router = createRouter({ history: createMemoryHistory(), routes: [{ path: "/rates", component: c.RatesPage }] });
		await router.push("/rates?view=rates");
		const view = mount(c.RatesPage, {}, router);
		await new Promise(setImmediate);
		await nextTick();
		assert.ok(view.text().includes("Mon, Sun"));
		assert.ok(view.text().includes("Changes to a shared tariff apply to every club where it is available."));
		assert.ok(!view.text().includes("Tariff edits are saved in Admin"));
		await locale("ru");
		assert.ok(!view.text().includes("Правки сохраняются в Admin"));
		assert.ok(view.text().includes("Изменения общего тарифа"));
		await locale("en");
		const editButton = view.find(node => node.props["aria-label"] === `Edit tariff: ${tariff.name}` && !node.props.disabled)[0];
		assert.ok(editButton);
		assert.ok(view.find(node => node.props["aria-label"] === `Delete tariff: ${tariff.name}` && node.props.disabled).length);
		assert.equal(loads, 2);
		editButton.props.onClick();
		await nextTick();
		const priceField = view.find(node => node.type === "VTextField" && node.props.label === "Price *")[0];
		priceField.props["onUpdate:modelValue"]("200");
		await nextTick();
		const form = view.find(node => node.props.id === "tariff-form")[0];
		await form.props.onSubmit({ preventDefault() {} });
		await new Promise(setImmediate);
		assert.deepEqual(edits, [{ name: tariff.name, price: 200, duration: tariff.duration, enabled: true, weekdays: [1, 7] }]);
		assert.ok(view.text().includes("200"));
		assert.equal(loads, 3);
		responseStatus = 403;
		await model.loadCatalog();
		assert.ok(model.state.catalogError);
		assert.equal(model.state.tariffs.length, 0);
		assert.equal(loads, 4);
		responseStatus = 200;
		await model.loadCatalog();
		assert.equal(model.state.reserve, false);
		assert.equal(model.state.tariffs[0]?.id, tariff.id);
		const refresh = () => view.find(n => n.type === "VBtn" && all(n, child => child.text === "Refresh list").length)[0].props.onClick();
		await refresh();
		assert.ok(view.text().includes("1,234.5"));
		centralDisconnected = true;
		await refresh();
		assert.equal(loads, 7);
		assert.ok(view.text().includes("200"), "Refresh after a network outage must show the Admin snapshot");
		currentGrant = null;
		await refresh();
		assert.equal(loads, 7, "Missing grant must prevent reading Admin's protected data");
		assert.ok(!view.text().includes(tariff.name));
		assert.ok(!view.text().includes("Unable to reach Central"));
		assert.ok(view.find(n => n.type === "VBtn" && n.props.to === "/auth?admin=tariffs").length, "Refresh must offer to renew the Admin grant");
		assert.equal(view.find(n => n.type === "VBtn" && "data-tariff-editor-trigger" in n.props)[0]?.props.disabled, true);
		currentGrant = grant;
		cacheStatus = 404;
		await refresh();
		assert.ok(view.text().includes("Admin has no cached tariffs for this club yet"));
		cacheStatus = 200;
		await refresh();
		assert.equal(loads, 9);
		assert.ok(view.text().includes(tariff.name));
		cached.pending = true;
		centralDisconnected = false;
		await globalThis.refreshTariffsOnTick?.();
		assert.ok(view.text().includes("200"), "The saved price must stay visible until Admin has replayed the edit");
		assert.ok(!view.text().includes("1,234.5"));
		await refresh();
		assert.ok(view.text().includes("200"), "Manual refresh must also keep the pending edit visible");
		const schedule = { enabled: true, weekdays: [2, 4] };
		const syncedTariff = { ...tariff, price: 200 };
		c.client.setConfig({ fetch: async request => {
			const url = new URL(request.url);
			if (url.pathname === "/Tariff/Schedule") return Response.json(schedule);
			if (url.pathname === "/Tariff/Index") return Response.json({ items: [syncedTariff], total: 1, pages: 1 });
			return centralFetch(request);
		} });
		cached.pending = false;
		await globalThis.refreshTariffsOnTick?.();
		assert.ok(view.text().includes("200"));
		assert.ok(view.text().includes("Tue, Thu"), "The open page must read the Central schedule after sync");
		assert.ok(!view.text().includes("Changes to a shared tariff apply"), "The page must leave reserve mode after sync");
	}
	console.log(`PASS tariff_localization_${scenario}`);
} finally { for (const app of apps) app.unmount(); }

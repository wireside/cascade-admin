import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { rolldown } from "rolldown";
import { parse, compileScript } from "@vue/compiler-sfc";
import { transformVueSFC } from "@vue-macros/reactivity-transform/api";
import { createSSRApp, h, nextTick } from "vue";
import { renderToString } from "vue/server-renderer";
import { createVuetify } from "vuetify";
import { en, ru } from "vuetify/locale";
import { routerKey } from "vue-router";

const scenario = process.argv[2];
const dashboard = scenario === "dashboard";
assert.ok(["default", "saved", "invalid", "switch", "reload", "storage-unavailable", "browser-ru", "browser-priority", "browser-language-only", "browser-unsupported", "browser-unavailable", "saved-ru", "dashboard"].includes(scenario));
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const values = new Map(scenario === "saved" ? [["app-language", "en"]] : scenario === "saved-ru" ? [["app-language", "ru"]] : scenario === "invalid" ? [["app-language", "de"]] : []);
const browser = ["default", "invalid", "saved-ru", "dashboard"].includes(scenario)
	? { languages: ["en-US", "ru-RU"], language: "en-US" }
	: scenario === "browser-priority" ? { languages: ["de-DE", "EN-gb", "ru-RU"], language: "de-DE" }
	: scenario === "browser-language-only" ? { language: "en-GB" }
	: scenario === "browser-unsupported" ? { languages: ["de-DE", "fr-FR"], language: "de-DE" }
	: scenario === "browser-unavailable" ? undefined
	: { languages: ["ru-RU", "en-US"], language: "ru-RU" };
Object.defineProperty(globalThis, "navigator", { value: browser, configurable: true });
globalThis.localStorage = {
	getItem(key) { if (scenario === "storage-unavailable" && key === "app-language") throw new Error("Storage unavailable"); return values.get(key) ?? null; },
	setItem(key, value) { if (scenario === "storage-unavailable") throw new Error("Storage unavailable"); values.set(key, String(value)); },
};

const build = async () => {
	const bundle = await rolldown({
		input: "language-entry",
		platform: "node",
		external: ["vue", "vue-i18n", "vue-router"],
		resolve: { alias: { "@": path.join(root, "src") } },
		plugins: [{
			name: "language-entry",
			resolveId(id) { if (id === "language-entry" || dashboard && ["vuetify", "@/store/deviceCatalog", "@/store/auth"].includes(id)) return id; },
			load(id) {
				if (id === "language-entry") return `
					export * from "@/plugins/language.js";
					export { deviceOperationsI18n as i18n } from "@/plugins/deviceOperationsI18n.js";
					export { translateServiceMessage } from "@/helpers/serviceMessage";
					export { default as LanguageSelect } from "@/components/menus/LanguageSelect.vue";
					export { client } from "@/client/client.gen";
					export { configureCentralClient } from "@/../tests/central-client-test";
					export { getAdminIndex, postAuthLogin } from "@/client/sdk.gen";
					${dashboard ? `export { default as Layout } from "@/layouts/default.vue";
						export { default as ProfileMenu } from "@/components/menus/ProfileMenu.vue";
						export { default as DevicesToolbar } from "@/components/devices/DevicesToolbar.vue";
						export { default as ClubLayoutToolbar } from "@/components/club-layout/ClubLayoutToolbar.vue";
						export { deviceStatus, deviceDisks } from "@/utils/device";
						export { default as Summary } from "@/components/dashboard/DashboardSummaryMetrics.vue";` : ""}
				`;
				if (id === "vuetify") return "export const useDisplay = () => ({ lgAndUp: { value: true } });";
				if (id === "@/store/deviceCatalog") return "export const useDeviceCatalogStore = () => ({ bootcamps: [], devices: [], mode: 'offline', connectionMode: globalThis.languageTestConnectionMode });";
				if (id === "@/store/auth") return 'export const useAuthStore = () => ({ isAuthenticated: true, user: { userName: "Developer Name", phone: "8887777777" } });';
			},
			transform(source, id) {
				if (!id.endsWith(".vue")) return;
				const code = transformVueSFC(source, id)?.code ?? source;
				const compiled = compileScript(parse(code, { filename: id }).descriptor, { id: "language-select", inlineTemplate: true }).content;
				return dashboard && !id.endsWith("ConnectionStatus.vue") ? `
					import { watch } from "vue";
					import { useAuthStore as mockAuthStore } from "@/store/auth";
					const useAuthStore = mockAuthStore;
					const useRoute = () => globalThis.languageTestRoute ?? ({ path: "/", meta: { title: "Дашборд" } });
					const useEventListener = () => {};
					const useTestStore = () => ({ loading: false });
				` + compiled : compiled;
			},
		}],
	});
	const { output } = await bundle.generate({ format: "esm", paths: id => import.meta.resolve(id) });
	await bundle.close();
	return import(`data:text/javascript;base64,${Buffer.from(output[0].code + `\n// ${Math.random()}`).toString("base64")}`);
};

const compiled = await build();
const vuetify = createVuetify({ locale: { messages: { en, ru } } });
const app = createSSRApp({ render: () => h(compiled.LanguageSelect) });
let select;
app.component("VSelect", {
	props: ["items", "modelValue", "label"],
	setup(props, { emit }) {
		select = { props, choose: value => emit("update:modelValue", value) };
		return () => h("select", { "aria-label": props.label }, props.items.map(item => h("option", { value: item.value, selected: item.value === props.modelValue }, item.title)));
	},
});
app.use(compiled.i18n);
app.use(compiled.languagePlugin, vuetify.locale, compiled.i18n);
const requests = [];
compiled.configureCentralClient("http://central.test");
compiled.client.setConfig({ fetch: async request => {
	requests.push({ path: new URL(request.url).pathname, language: request.headers.get("Accept-Language") });
	return Response.json([]);
} });

const expected = ["default", "saved", "invalid", "browser-priority", "browser-language-only", "browser-unsupported", "browser-unavailable", "dashboard"].includes(scenario) ? "en" : "ru";
assert.equal(compiled.getLanguage(), expected);
assert.equal(vuetify.locale.current.value, expected);
assert.equal(compiled.i18n.global.locale.value, expected);
assert.equal(vuetify.locale.t("$vuetify.noDataText"), expected === "ru" ? ru.noDataText : en.noDataText);
const markup = await renderToString(app);
assert.match(markup, /English/);
assert.match(markup, /Русский/);
assert.deepEqual(select.props.items.map(item => item.value), ["en", "ru"]);
assert.equal(select.props.modelValue, expected);
if (dashboard) {
	const renderDashboard = async route => {
		globalThis.languageTestRoute = route;
		const page = createSSRApp(compiled.Layout);
		page.use(compiled.i18n);
		page.provide(routerKey, {});
		for (const name of ["VMain", "VNavigationDrawer", "VBtn", "VIcon", "VAvatar", "VImg", "VRow", "VCol", "SBadge", "SFinanceTile",
			"VSheet", "VList", "VListItem", "VListSubheader", "VTextField", "VSelect", "VBtnToggle", "VDivider", "ClubLayoutWall",
			"VSkeletonLoader", "SDashboardPanel", "SSearchBar", "RouterLink", "NavMenu", "VSpacer"]) {
			page.component(name, { setup: (_, { attrs, slots }) => () => h("div", attrs, slots.default?.()) });
		}
		page.component("ProfileMenu", compiled.ProfileMenu);
		page.component("VMenu", { setup: (_, { attrs, slots }) => () => h("div", attrs, [
			slots.activator?.({ props: {} }), slots.default?.(),
		]) });
		page.component("RouterView", { setup: (_, { slots }) => () => route?.path === "/club-map"
			? slots.default({ Component: h(compiled.ClubLayoutToolbar, { activeTool: { mode: "select" } }) }) : [
			slots.default({ Component: compiled.Summary }), h(compiled.DevicesToolbar),
		] });
		return renderToString(page);
	};
	const english = await renderDashboard();
	assert.match(english, /Алексей Топоров/);
	for (const [mode, label, tone] of [["primary", "Online", "success"], ["fallback", "Reserve", "warning"], ["offline", "Offline", "error"]]) {
		globalThis.languageTestConnectionMode = mode;
		for (const path of ["/", "/clients", "/games", "/apps", "/rates", "/payments", "/devices", "/club-map"]) {
			const html = await renderDashboard({ path, meta: {} });
			const profileStart = html.indexOf("profile-menu__dropdown");
			assert.ok(profileStart >= 0, path);
			const header = html.slice(0, profileStart);
			const profile = html.slice(profileStart, html.indexOf("</header>"));
			assert.doesNotMatch(header, /role="status"/, path);
			assert.match(profile, new RegExp(`title="${label}"[^>]*>.*?profile-menu__connection-dot bg-${tone}`, "s"), path);
			assert.match(profile, new RegExp(`Developer Name</span><span role="status"[^>]*>${label}</span>`), path);
		}
	}
	globalThis.languageTestConnectionMode = "fallback";
	assert.equal((english.match(/>Dashboard</g) ?? []).length, 2);
	assert.match(english, /placeholder="Client"/);
	assert.match(english, /label="Revenue"/);
	assert.match(english, />Devices<.*All devices/s);
	assert.match(english, />Edit</);
	const clubMapRoute = { path: "/club-map", meta: { title: "Карта клуба" } };
	const clientsRoute = { path: "/clients", meta: { titleKey: "clients.title", parentTitleKey: "clients.title" } };
	const englishMap = await renderDashboard(clubMapRoute);
	assert.match(englishMap, />Club map</);
	assert.match(englishMap, /title="Select item"/);
	assert.match(englishMap, /title="Straight wall"/);
	assert.equal(((await renderDashboard(clientsRoute)).match(/>Clients</g) ?? []).length, 2);
	assert.deepEqual(compiled.deviceStatus({ online: false }), { label: "Powered off", tone: "secondary" });
	assert.deepEqual(compiled.deviceStatus({ online: true, sessionCompleted: true, session: { status: 1 } }), { label: "Powered on", tone: "success" });
	assert.deepEqual(compiled.deviceStatus({ online: false, sessionCompleted: true, session: { status: 1 } }), { label: "Powered off", tone: "secondary" });
	assert.deepEqual(compiled.deviceStatus({ online: null, sessionCompleted: true, session: { status: 1 } }), { label: "No data", tone: "secondary" });
	assert.equal(compiled.deviceDisks([{ capacityGb: 128, freeGb: 64 }])[0].caption, "64 GB free of 128 GB");
	assert.doesNotMatch(english, /Дашборд|Выручка/);
	select.choose("ru");
	for (const [mode, label] of [["primary", "Онлайн"], ["fallback", "Резерв"], ["offline", "Оффлайн"]]) {
		globalThis.languageTestConnectionMode = mode;
		assert.match(await renderDashboard(), new RegExp(`role="status"[^>]*>${label}</span>`));
	}
	const russian = await renderDashboard();
	assert.equal((russian.match(/>Дашборд</g) ?? []).length, 2);
	assert.match(russian, /label="Выручка"/);
	assert.match(russian, />Устройства<.*Все устройства/s);
	const russianMap = await renderDashboard(clubMapRoute);
	assert.match(russianMap, />Карта клуба</);
	assert.match(russianMap, /title="Выбор элемента"/);
	assert.match(russianMap, /title="Прямая стена"/);
	assert.equal(((await renderDashboard(clientsRoute)).match(/>Клиенты</g) ?? []).length, 2);
	assert.deepEqual(compiled.deviceStatus({ online: false }), { label: "Выключен", tone: "secondary" });
	assert.deepEqual(compiled.deviceStatus({ online: true, sessionCompleted: true, session: { status: 1 } }), { label: "Включен", tone: "success" });
	assert.deepEqual([0, 1, 2, 5, 21].map(count => compiled.i18n.global.t("devices.deviceCount", count)),
		["0 устройств", "1 устройство", "2 устройства", "5 устройств", "21 устройство"]);
}
await compiled.postAuthLogin({ body: { phone: "test@example.test", password: "password" } });
assert.equal(requests.at(-1).language, null, "The SDK must not select the language of backend message codes");

if (["switch", "reload", "storage-unavailable"].includes(scenario)) {
	select.choose("en");
	await nextTick();
	assert.equal(compiled.getLanguage(), "en");
	assert.equal(vuetify.locale.current.value, "en");
	assert.equal(compiled.i18n.global.locale.value, "en");
	assert.equal(compiled.i18n.global.t("auth.login"), "Sign in");
	assert.equal(compiled.translateServiceMessage("Auth.InvalidCredentials"), "Invalid phone number, email or password.");
	assert.equal(vuetify.locale.t("$vuetify.noDataText"), en.noDataText);
	await compiled.getAdminIndex();
	assert.equal(requests.at(-1).language, null, "Changing UI language must not change the API contract");
	if (scenario !== "storage-unavailable") assert.equal(values.get("app-language"), "en");
	if (scenario === "reload") {
		const reloaded = await build();
		assert.equal(reloaded.getLanguage(), "en", "Reload must restore the saved choice");
	} else {
		select.choose("ru");
		await nextTick();
		assert.equal(vuetify.locale.current.value, "ru");
		assert.equal(compiled.i18n.global.locale.value, "ru");
		await compiled.getAdminIndex();
		assert.equal(requests.at(-1).language, null);
	}
}

console.log(`PASS language_${scenario}`);

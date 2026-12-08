import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { rolldown } from "rolldown";
import { parse, compileScript } from "@vue/compiler-sfc";
import { createSSRApp, h, nextTick } from "vue";
import { renderToString } from "vue/server-renderer";
import { createVuetify } from "vuetify";
import { en, ru } from "vuetify/locale";

const scenario = process.argv[2];
assert.ok(["default", "saved", "invalid", "switch", "reload", "storage-unavailable", "browser-ru", "browser-priority", "browser-language-only", "browser-unsupported", "browser-unavailable", "saved-ru"].includes(scenario));
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const values = new Map(scenario === "saved" ? [["app-language", "en"]] : scenario === "saved-ru" ? [["app-language", "ru"]] : scenario === "invalid" ? [["app-language", "de"]] : []);
const browser = ["default", "invalid", "saved-ru"].includes(scenario)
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
		external: ["vue", "vue-i18n"],
		resolve: { alias: { "@": path.join(root, "src") } },
		plugins: [{
			name: "language-entry",
			resolveId(id) { if (id === "language-entry") return id; },
			load(id) {
				if (id === "language-entry") return `
					export * from "@/plugins/language.js";
					export { deviceOperationsI18n as i18n } from "@/plugins/deviceOperationsI18n.js";
					export { translateServiceMessage } from "@/helpers/serviceMessage";
					export { default as LanguageSelect } from "@/components/menus/LanguageSelect.vue";
					export { client } from "@/client/client.gen";
					export { configureCentralClient } from "@/../tests/central-client-test";
					export { getAdminIndex, postAuthLogin } from "@/client/sdk.gen";
				`;
			},
			transform(source, id) {
				if (!id.endsWith(".vue")) return;
				return compileScript(parse(source, { filename: id }).descriptor, { id: "language-select", inlineTemplate: true }).content;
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

const expected = ["default", "saved", "invalid", "browser-priority", "browser-language-only", "browser-unsupported", "browser-unavailable"].includes(scenario) ? "en" : "ru";
assert.equal(compiled.getLanguage(), expected);
assert.equal(vuetify.locale.current.value, expected);
assert.equal(compiled.i18n.global.locale.value, expected);
assert.equal(vuetify.locale.t("$vuetify.noDataText"), expected === "ru" ? ru.noDataText : en.noDataText);
const markup = await renderToString(app);
assert.match(markup, /English/);
assert.match(markup, /Русский/);
assert.deepEqual(select.props.items.map(item => item.value), ["en", "ru"]);
assert.equal(select.props.modelValue, expected);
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

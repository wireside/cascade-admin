import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { rolldown } from "rolldown";

const scenario = process.argv[2];
assert.ok(["catalog", "fallback", "en", "ru"].includes(scenario));
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
globalThis.localStorage = { getItem: key => key === "app-language" ? "en" : null };
const bundle = await rolldown({
	input: "service-messages-entry", platform: "node", external: ["vue", "vue-i18n"],
	resolve: { alias: { "@": path.join(root, "src") } },
	plugins: [{
		name: "service-messages-test",
		resolveId: id => id === "service-messages-entry" ? id : undefined,
		load: id => id === "service-messages-entry" ? `
			export { deviceOperationsI18n as i18n } from "@/plugins/deviceOperationsI18n";
			export { translateServiceMessage } from "@/helpers/serviceMessage";
			export { createTariffCatalogModel } from "@/composables/useTariffCatalog";
			export { createTariffEditorModel } from "@/composables/useTariffEditor";
			export { client } from "@/client/client.gen";
		` : undefined,
	}],
});
const { output } = await bundle.generate({ format: "esm", paths: id => import.meta.resolve(id) });
await bundle.close();
const { i18n, translateServiceMessage, createTariffCatalogModel, createTariffEditorModel, client } =
	await import(`data:text/javascript;base64,${Buffer.from(output[0].code).toString("base64")}`);

if (scenario === "catalog") {
	const groups = ["Auth", "Organization", "Device", "Tariff", "Admin"];
	const codes = locale => groups.flatMap(group => Object.keys(i18n.global.getLocaleMessage(locale)[group]).map(key => `${group}.${key}`)).sort();
	const english = codes("en");
	assert.equal(english.length, 48, "All existing backend resource keys must be transferred");
	assert.deepEqual(english, codes("ru"));
	const walk = async directory => (await Promise.all((await readdir(directory, { withFileTypes: true }))
		.map(entry => entry.isDirectory() ? walk(path.join(directory, entry.name)) : entry.name.endsWith(".cs") ? [path.join(directory, entry.name)] : []))).flat();
	const central = path.resolve(root, "../Back/src/Server/Vozhak.Club.Server.Central");
	for (const file of [...await walk(path.join(central, "Services")), ...await walk(path.join(central, "Transport/MagicOnion/Services"))]) {
		for (const [, code] of (await readFile(file, "utf8")).matchAll(/"((?:Auth|Organization|Device|Tariff|Admin)\.[A-Z][A-Za-z]+)(?=[" ])/g)) {
			assert.ok(english.includes(code), `Missing translation of backend code ${code} in ${file}`);
		}
	}
	for (const code of english) {
		i18n.global.locale.value = "en";
		const en = translateServiceMessage(code, "", { AdminName: "HOST-D", LastPingAtUtc: "12:00" });
		i18n.global.locale.value = "ru";
		const ru = translateServiceMessage(code, "", { AdminName: "HOST-D", LastPingAtUtc: "12:00" });
		assert.ok(en && ru && en !== code && ru !== code && en !== ru, `Both translations must resolve: ${code}`);
		if (code.startsWith("Admin.")) assert.ok(en.includes("HOST-D") && ru.includes("HOST-D"));
	}
} else if (scenario === "fallback") {
	i18n.global.locale.value = "en";
	assert.equal(translateServiceMessage("Auth.FutureError"), "Unable to complete the request. Please try again.");
	assert.equal(translateServiceMessage("Auth.FutureError", "rates.errors.request"), "Unable to complete the request to Central. Please try again.");
	assert.equal(translateServiceMessage(undefined, "rates.errors.notFound"), i18n.global.t("rates.errors.notFound"));
	assert.equal(translateServiceMessage(""), "");
	assert.equal(translateServiceMessage("Legacy error text"), "Legacy error text");
	i18n.global.locale.value = "ru";
	assert.equal(translateServiceMessage("Auth.FutureError"), "Не удалось выполнить запрос. Повторите попытку.");
} else {
	i18n.global.locale.value = scenario;
	const requests = [];
	client.setConfig({ baseUrl: "http://central.test", fetch: async request => {
		requests.push(new URL(request.url).pathname);
		return Response.json({ message: "Organization.ParentRequired", field: "parentId" }, { status: 400 });
	} });
	const catalog = createTariffCatalogModel();
	await catalog.loadOrganizations();
	const expected = scenario === "ru" ? "Идентификатор родительского объекта не должен быть пустым." : "Parent ID must not be empty.";
	assert.equal(catalog.state.organizationError, expected, "A real SDK error must be translated before display");
	const editor = createTariffEditorModel();
	await editor.open(null, "organization-id");
	assert.equal(editor.state.scopeError, expected);
	assert.deepEqual(requests, ["/Organization/Index", "/Cluster/Index"]);
	catalog.dispose(); editor.dispose();
}
console.log(`PASS service_messages_${scenario}`);

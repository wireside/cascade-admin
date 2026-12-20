import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { rolldown } from "rolldown";
import { createSSRApp, h } from "vue";
import { disposePinia } from "pinia";
import { PiniaColada, PiniaColadaQueryHooksPlugin } from "@pinia/colada";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const scenario = process.argv[2];
assert.ok(["query", "mutation"].includes(scenario), `Unknown scenario: ${scenario}`);

const bundle = await rolldown({
	input: "api-plugin-test-entry",
	platform: "node",
	external: ["vue", "vue-i18n", "pinia", "@pinia/colada"],
	resolve: { alias: { "@": path.join(root, "src") } },
	plugins: [{
		name: "api-plugin-test-entry",
		resolveId(id, importer) {
			if (id === "api-plugin-test-entry") return id;
			if (id === "vuetify/labs/rules") return "test-rules";
			if (id === "./vuetify" && importer?.replaceAll("\\", "/").endsWith("/plugins/index.js")) return "test-vuetify";
			if (id === "@/router") return "test-router";
		},
		load(id) {
			if (id === "api-plugin-test-entry") return 'export { registerPlugins } from "@/plugins/index.js"; export { client } from "@/client/client.gen";';
			if (id === "test-vuetify") return 'export default { locale: { current: { value: "ru" } }, install() {} };';
			if (id === "test-rules") return 'export const createRulesPlugin = () => ({ install() {} });';
			if (id === "test-router") return `
				import { effectScope } from "vue";
				import { useQuery, useMutation } from "@pinia/colada";
				import { getAdminIndexQuery, postAuthLoginMutation } from "@/client/@pinia/colada.gen";
				export default { install(app) {
					const scope = effectScope();
					app.config.globalProperties.apiProbe = app.runWithContext(() => scope.run(() => ({
						scope,
						query: useQuery({ ...getAdminIndexQuery(), enabled: false }),
						mutation: useMutation(postAuthLoginMutation()),
					})));
				} };
			`;
		},
	}],
});
const { output } = await bundle.generate({ format: "esm", paths: (id) => import.meta.resolve(id) });
await bundle.close();
const compiled = await import(`data:text/javascript;base64,${Buffer.from(output[0].code).toString("base64")}`);
compiled.client.setConfig({ baseUrl: "http://central.test" });

const requests = [];
const admins = [{ connectionId: "test-connection", adminName: "Test Admin" }];
const login = { isAuthenticated: true, authToken: "autonomous-test-token" };
const credentials = { phone: "9000000000", password: "test-password" };
globalThis.fetch = async (input, init) => {
	const request = new Request(input, init);
	const url = new URL(request.url);
	assert.equal(url.origin, "http://central.test");
	const body = request.method === "POST" ? await request.json() : null;
	requests.push({ method: request.method, path: url.pathname, body });
	if (request.method === "GET" && url.pathname === "/Admin/Index") return Response.json(admins);
	if (request.method === "POST" && url.pathname === "/Auth/Login") return Response.json(login);
	throw new Error(`Unexpected autonomous request: ${request.method} ${url.pathname}`);
};

const observedQueries = [];
const observedMutations = [];
const app = createSSRApp({ render: () => h("div") });
const use = app.use;
app.use = function (plugin, ...options) {
	if (plugin === PiniaColada) {
		if (process.argv.includes("--without-colada")) return this;
		options = [{
			...options[0],
			queryOptions: { gcTime: 0 },
			plugins: [PiniaColadaQueryHooksPlugin({ onSuccess: (data) => observedQueries.push(data) })],
			mutationOptions: { gcTime: 0, onSuccess: (data) => observedMutations.push(data) },
		}];
	}
	return use.call(this, plugin, ...options);
};

try {
	compiled.registerPlugins(app);
	const { query, mutation } = app.config.globalProperties.apiProbe;
	if (scenario === "query") {
		await query.refetch();
		assert.deepEqual(query.data.value, admins);
		assert.deepEqual(observedQueries, [admins], "The installed query plugin must observe the SDK request");
		assert.deepEqual(requests, [{ method: "GET", path: "/Admin/Index", body: null }]);
	} else {
		const result = await mutation.mutateAsync({ body: credentials });
		assert.deepEqual(result, login);
		assert.deepEqual(observedMutations, [login], "Navigation mutations must receive globally installed options");
		assert.deepEqual(requests, [{ method: "POST", path: "/Auth/Login", body: credentials }]);
	}
} finally {
	app.config.globalProperties.apiProbe?.scope.stop();
	if (app.config.globalProperties.$pinia) disposePinia(app.config.globalProperties.$pinia);
}

console.log(`PASS api_plugins_${scenario}`);

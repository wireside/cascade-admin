import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { rolldown } from "rolldown";
import { compileScript, parse } from "@vue/compiler-sfc";
import { transformVueSFC } from "@vue-macros/reactivity-transform/api";
import { proxyRefs } from "vue";
import { disposePinia } from "pinia";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const scenario = process.argv[2];
const scenarios = ["saved-token", "login-switch", "confirm-switch", "logout", "logout-error", "clear-session", "public-auth", "anonymous", "restore-cached", "expired-cached", "retry-restore", "profile-logout", "profile-logout-error", "profile-logout-device", "auth-home-login", "auth-home-email", "auth-home-confirmation", "auth-home-restored", "admin-login", "admin-restore", "admin-no-fallback-on-denial", "admin-prepare-after-login", "admin-reauth-tariffs"];
assert.ok(scenarios.includes(scenario), `Unknown scenario: ${scenario}`);

const reauthTariffs = scenario === "admin-reauth-tariffs";
const authHomeScenario = scenario.startsWith("auth-home-") || reauthTariffs;
const logoutOnDevices = scenario === "profile-logout-device";
const loginFormScenario = ["auth-home-login", "auth-home-email"].includes(scenario) || reauthTariffs;
const values = new Map(scenario === "anonymous" || scenario.startsWith("admin-") ? [] : [["auth-token", "previous-user-token"]]);
if (scenario.endsWith("-cached") || scenario === "retry-restore") values.set("auth-user", JSON.stringify({ id: "cached-user" }));
globalThis.localStorage = {
	getItem: (key) => values.get(key) ?? null,
	setItem: (key, value) => values.set(key, String(value)),
	removeItem: (key) => values.delete(key),
};
const offlineUser = { id: "local-user", userName: "Local user" };
const grant = { token: "admin-grant", locationId: "club", expiresAtUtc: new Date(Date.now() + 60_000).toISOString(), user: offlineUser };
const tabValues = new Map(scenario === "admin-restore" ? [["offline-session-grant", JSON.stringify({ ...grant, userId: offlineUser.id })]] : []);
globalThis.sessionStorage = {
	getItem: key => tabValues.get(key) ?? null,
	setItem: (key, value) => tabValues.set(key, String(value)),
	removeItem: key => tabValues.delete(key),
};
const requests = [];
const navigation = [];
globalThis.testAuthQuery = reauthTariffs ? { admin: "tariffs" } : {};
globalThis.testProfileRouter = { replace: async (target) => navigation.push({ target, token: values.get("auth-token") }) };
const user = { id: "next-user", userName: "Test User" };
globalThis.fetch = async (input, init) => {
	const request = new Request(input, init);
	const url = new URL(request.url);
	if (url.origin === "http://127.0.0.1:5246") {
		requests.push({ path: url.pathname, authorization: request.headers.get("Authorization") });
		if (url.pathname === "/OfflineSessions/Login") {
			const credentials = await request.json();
			if (reauthTariffs && credentials.password === "incorrect") return Response.json({ message: "Auth.InvalidCredentials" }, { status: 401 });
			assert.deepEqual(credentials, { login: "operator@example.test", password: "test-password" });
			assert.equal(request.headers.get("Authorization"), null);
			return Response.json(grant);
		}
		if (url.pathname === "/OfflineSessions/Logout") {
			assert.equal(request.headers.get("Authorization"), "Bearer admin-grant");
			return new Response(null, { status: 204 });
		}
		if (url.pathname === "/OfflineSessions/Authorize") {
			assert.equal(url.searchParams.get("locationId"), "club");
			assert.equal(url.searchParams.get("operatorId"), user.id);
			assert.equal(request.headers.get("Authorization"), "Bearer next-user-token");
			return Response.json({ ...grant, user });
		}
		assert.fail(url.pathname);
	}
	assert.equal(url.origin, "http://central.test");
	requests.push({ path: url.pathname, authorization: request.headers.get("Authorization"), headers: request.headers });
	if (url.pathname === "/Auth/Logout") {
		if (scenario.endsWith("logout-error")) throw new TypeError("Simulated network failure");
		return new Response(null, { status: 204 });
	}
	if (url.pathname === "/Auth/Login" && loginFormScenario && !reauthTariffs) {
		const expectedLogin = scenario === "auth-home-email" ? "operator@example.test" : "+7 (900) 000-00-00";
		assert.deepEqual(await request.json(), { phone: expectedLogin, password: "test-password" });
	}
	if (url.pathname === "/Auth/Login" && scenario.startsWith("admin-") && scenario !== "admin-prepare-after-login") {
		if (scenario === "admin-no-fallback-on-denial") return Response.json({ message: "Invalid credentials" }, { status: 401 });
		throw new TypeError("Central is unavailable");
	}
	if (["/Auth/Login", "/Auth/ConfirmPhone"].includes(url.pathname)) {
		return Response.json({ isAuthenticated: true, authToken: "next-user-token", user });
	}
	if (url.pathname === "/Auth/Register") return Response.json({ requiresPhoneConfirmation: true, phone: "9000000000" });
	if (url.pathname === "/Auth/ResendPhoneCode") return Response.json({ phone: "9000000000" });
	if (url.pathname === "/Auth/Me") {
		if (scenario === "expired-cached") return new Response(null, { status: 401 });
		if (scenario === "retry-restore" && requests.length === 1) return new Response(null, { status: 503 });
		return Response.json(user);
	}
	if (url.pathname === "/Admin/Index") return Response.json([]);
	if (url.pathname === "/Client/Index") return Response.json([{ locationId: "club", device: { id: "device", locationId: "club" } }]);
	throw new Error(`Unexpected autonomous request: ${request.method} ${url.pathname}`);
};

const bundle = await rolldown({
	input: "auth-test-entry",
	platform: "node",
	external: ["vue", "vue-i18n", "pinia", "@pinia/colada", "vue-router-real"],
	resolve: { alias: { "@": path.join(root, "src") } },
	plugins: [{
		name: "auth-test-entry",
		resolveId(id) {
			if (id === "auth-test-entry") return id;
			if (id === "vue-router") return "test-profile-router";
			if (id === "virtual:generated-layouts" || id === "~pages") return id;
			if (id === "vuetify/labs/rules") return "test-rules";
			if (id === "@/plugins") return "test-app-plugins";
			if (id === "./App.vue") return "test-app";
			if (id.startsWith("@/assets/") && authHomeScenario) return "test-auth-asset";
			if (id === "@/helpers/formatter") return "test-formatter";
			if (id === "@/helpers/utils") return "test-utils";
		},
		load(id) {
			if (id === "auth-test-entry") return `
				import "@/main.js";
				export * as sdk from "@/client/sdk.gen";
				export { client } from "@/client/client.gen";
				export { useAuthStore } from "@/store/auth.js";
				export { appContext, startupRequest } from "@/plugins";
				${loginFormScenario ? 'export { default as AuthForm } from "@/components/forms/AuthForm.vue";' : ""}
				${authHomeScenario ? 'export { default as AuthPage } from "@/pages/auth.vue";' : ""}
				${scenario.startsWith("profile-logout") ? 'export { default as ProfileMenu } from "@/components/menus/ProfileMenu.vue";' : ""}
				${logoutOnDevices ? 'export { default as router } from "@/router/index.js";' : ""}
			`;
			if (id === "virtual:generated-layouts") return "export const setupLayouts = routes => routes;";
			if (id === "~pages") return 'export default ["/", "/auth", "/devices", "/test"].map(path => ({ path, component: {} }));';
			if (id === "test-profile-router" && logoutOnDevices) return `
				export { createRouter, createMemoryHistory as createWebHistory } from "vue-router-real";
				export const useRouter = () => globalThis.testProfileRouter;`;
			if (id === "test-profile-router") return "export const useRouter = () => globalThis.testProfileRouter; export const useRoute = () => ({ query: globalThis.testAuthQuery });";
			if (id === "test-rules") return "export const useRules = () => ({});";
			if (id === "test-auth-asset") return 'export default "";';
			if (id === "test-app") return "export default {};";
			if (id === "test-formatter") return "export const $formatter = {};";
			if (id === "test-utils") return "export const $utils = {};";
			if (id === "test-app-plugins") return `
				import { createPinia } from "pinia";
				import { PiniaColada } from "@pinia/colada";
				import { getAdminIndex } from "@/client/sdk.gen";
				export let appContext, startupRequest;
				export function registerPlugins(app) {
					appContext = app;
					app.use(createPinia()).use(PiniaColada, { queryOptions: { gcTime: 0 }, mutationOptions: { gcTime: 0 } });
					app.mount = () => {};
					if (${JSON.stringify(scenario)} === "saved-token") startupRequest = getAdminIndex();
				}
			`;
		},
		transform(code, id) {
			if (id.replaceAll("\\", "/").endsWith("/src/router/index.js")) return code.replace("import.meta.env.BASE_URL", '"/"');
			if (id.endsWith("offlineAdmin.js")) return code.replace("import.meta.env?.VITE_OFFLINE_ADMIN_URL", JSON.stringify(scenario.startsWith("admin-") ? "http://127.0.0.1:5246" : ""));
			if (/[/\\](ProfileMenu|auth|AuthForm)\.vue$/.test(id)) {
				const source = transformVueSFC(code, id)?.code ?? code;
				const { descriptor } = parse(source, { filename: id });
				return 'import { watch } from "vue"; import { useAuthStore } from "@/store/auth.js";\n' + compileScript(descriptor, { id: "profile-menu-test" }).content;
			}
			if (id.replaceAll("\\", "/").endsWith("/src/main.js")) {
				return code.replace("import.meta.env.VITE_CENTRAL_API_BASE_URL", JSON.stringify("http://central.test"));
			}
			if (id.replaceAll("\\", "/").endsWith("/store/auth.js")) return `import { defineStore } from "pinia";\n${code}`;
		},
	}],
});
const { output } = await bundle.generate({ format: "esm", paths: (id) => import.meta.resolve(id === "vue-router-real" ? "vue-router" : id) });
await bundle.close();
const { sdk, appContext, startupRequest, useAuthStore, ProfileMenu, AuthPage, AuthForm, router } = await import(`data:text/javascript;base64,${Buffer.from(output[0].code).toString("base64")}`);
const store = appContext.runWithContext(() => useAuthStore());
const expectLastAuthorization = (expected) => assert.equal(requests.at(-1)?.authorization, expected, "The request must use the current session token");

try {
	if (reauthTariffs) {
		store.setSession("central-token", offlineUser);
		await new Promise(setImmediate);
		requests.length = 0;
		const page = appContext.runWithContext(() => AuthPage.setup({}, { expose() {} }));
		assert.deepEqual(navigation, [], "The authenticated user must be able to open the Admin sign-in form");
		const form = proxyRefs(appContext.runWithContext(() => AuthForm.setup({}, { expose() {}, emit: event => {
			if (event === "done") return page.finishSignIn();
		} })));
		form.phone = "operator@example.test";
		form.password = "incorrect";
		await form.submit({ valid: true });
		assert.equal(form.errorMessage, "auth.errors.offlineCredentials");
		assert.equal(store.token, "central-token");
		assert.deepEqual(navigation, []);
		form.password = "test-password";
		await form.submit({ valid: true });
		assert.equal(store.isAuthenticated, true);
		assert.equal(store.offline, true);
		assert.equal(JSON.parse(tabValues.get("offline-session-grant")).token, grant.token);
		assert.deepEqual(navigation, [{ target: "/rates?view=rates", token: undefined }]);
		assert.deepEqual(requests.map(item => item.path), ["/Auth/Login", "/OfflineSessions/Login", "/Auth/Login", "/OfflineSessions/Login"]);
	} else if (scenario === "admin-prepare-after-login") {
		await store.login({ phone: "operator@example.test", password: "test-password" });
		await new Promise(setImmediate);
		assert.ok(tabValues.has("offline-session-grant"));
		assert.deepEqual(requests.map(item => item.path), ["/Auth/Login", "/Client/Index", "/OfflineSessions/Authorize"]);
	} else if (scenario.startsWith("admin-")) {
		const credentials = { phone: "operator@example.test", password: "test-password" };
		if (scenario === "admin-no-fallback-on-denial") {
			await assert.rejects(store.login(credentials), /Invalid credentials/);
			assert.deepEqual(requests.map(item => item.path), ["/Auth/Login"]);
		} else {
			if (scenario === "admin-login") {
				await store.login(credentials);
				assert.deepEqual(requests.map(item => item.path), ["/Auth/Login", "/OfflineSessions/Login"]);
			} else {
				await store.bootstrap();
				assert.deepEqual(requests, []);
			}
			assert.equal(store.isAuthenticated, true);
			assert.equal(store.offline, true);
			assert.equal(store.user.id, offlineUser.id);
			assert.equal(store.token, null);
			await store.logout();
			assert.equal(store.isAuthenticated, false);
			assert.equal(tabValues.has("offline-session-grant"), false);
			assert.equal(requests.at(-1).path, "/OfflineSessions/Logout");
		}
	} else if (scenario === "saved-token") {
		await startupRequest;
		expectLastAuthorization("Bearer previous-user-token");
	} else if (authHomeScenario) {
		if (scenario === "auth-home-restored") await store.bootstrap();
		appContext.runWithContext(() => AuthPage.setup({}, { expose() {} }));
		if (scenario === "auth-home-confirmation") {
			store.setPendingConfirmation("9000000000");
			assert.deepEqual(navigation, []);
			await store.confirmPhone("1234");
		} else if (loginFormScenario) {
			assert.deepEqual(navigation, []);
			const form = proxyRefs(appContext.runWithContext(() => AuthForm.setup({}, { expose() {}, emit() {} })));
			form.phone = scenario === "auth-home-email" ? " operator@example.test " : "+7 (900) 000-00-00";
			form.password = "test-password";
			await form.submit({ valid: true });
			assert.equal(form.errorMessage, "");
			assert.equal(requests.at(-1)?.path, "/Auth/Login");
			expectLastAuthorization(null);
		}
		assert.deepEqual(navigation, [{
			target: "/",
			token: scenario === "auth-home-restored" ? "previous-user-token" : "next-user-token",
		}]);
	} else if (scenario === "login-switch" || scenario === "confirm-switch") {
		if (scenario === "login-switch") await store.login({ phone: "9000000000", password: "test-password" });
		else {
			store.setPendingConfirmation("9000000000");
			await store.confirmPhone("1234");
		}
		expectLastAuthorization(null);
		assert.equal(store.token, "next-user-token");
		await sdk.getAdminIndex({ headers: { Authorization: "Bearer previous-user-token", "X-Test": "preserved" } });
		expectLastAuthorization("Bearer next-user-token");
		assert.equal(requests.at(-1).headers.get("X-Test"), "preserved");
		await sdk.getAuthMe();
		expectLastAuthorization("Bearer next-user-token");
	} else if (logoutOnDevices) {
		appContext.use(router);
		globalThis.testProfileRouter = router;
		await router.push("/devices");
		assert.equal(router.currentRoute.value.path, "/devices");
		assert.equal(store.isAuthenticated, true);
		const menu = appContext.runWithContext(() => ProfileMenu.setup({}, { expose() {} }));
		await menu.logout();
		assert.equal(router.currentRoute.value.path, "/auth");
		assert.equal(store.isAuthenticated, false);
		assert.equal(store.user, null);
		assert.equal(values.has("auth-token"), false);
		for (const path of ["/devices", "/test", "/"]) {
			await router.push(path);
			assert.equal(router.currentRoute.value.path, "/auth", `Signed-out navigation must block ${path}`);
		}
	} else if (["logout", "logout-error", "profile-logout", "profile-logout-error"].includes(scenario)) {
		if (ProfileMenu) {
			const menu = appContext.runWithContext(() => ProfileMenu.setup({}, { expose() {} }));
			await menu.logout();
			assert.deepEqual(navigation, [{ target: "/auth", token: undefined }], "Logout opens the sign-in page after clearing the session");
		} else {
			await store.logout();
		}
		assert.ok(requests.filter((item) => item.path === "/Auth/Logout").every((item) => item.authorization === "Bearer previous-user-token"));
		assert.ok(requests.some((item) => item.path === "/Auth/Logout"));
		assert.equal(store.token, null);
		assert.equal(localStorage.getItem("auth-token"), null);
		await sdk.getAdminIndex({ headers: { Authorization: "Bearer previous-user-token" } });
		expectLastAuthorization(null);
	} else if (["restore-cached", "expired-cached", "retry-restore"].includes(scenario)) {
		assert.equal(store.isAuthenticated, false);
		await Promise.all([store.bootstrap(), store.bootstrap()]);
		assert.equal(requests.length, 1, "Concurrent restoration shares one request");
		expectLastAuthorization("Bearer previous-user-token");
		if (scenario === "retry-restore") {
			assert.equal(values.get("auth-token"), "previous-user-token");
			assert.equal(store.isAuthenticated, true, "Temporary unavailability must preserve the open account");
			assert.equal(store.user?.id, "cached-user");
			await store.bootstrap();
			assert.equal(requests.length, 2);
		}
		assert.equal(store.isAuthenticated, scenario !== "expired-cached");
		assert.equal(store.user?.id, scenario === "expired-cached" ? undefined : user.id);
		assert.equal(values.has("auth-token"), scenario !== "expired-cached");
	} else if (scenario === "clear-session") {
		store.setSession("next-user-token", user);
		await sdk.getAdminIndex();
		expectLastAuthorization("Bearer next-user-token");
		store.clearSession();
		await sdk.getAdminIndex();
		expectLastAuthorization(null);
	} else if (scenario === "public-auth") {
		for (const endpoint of [sdk.postAuthLogin, sdk.postAuthRegister, sdk.postAuthConfirmPhone, sdk.postAuthResendPhoneCode]) {
			await endpoint({ body: { phone: "9000000000" }, headers: { Authorization: "Bearer previous-user-token" } });
			expectLastAuthorization(null);
		}
	} else {
		await sdk.getAuthMe({ headers: { Authorization: "Bearer previous-user-token" } });
		expectLastAuthorization(null);
	}
} finally {
	disposePinia(appContext.config.globalProperties.$pinia);
}
console.log(`PASS api_auth_${scenario}`);

import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { rolldown } from "rolldown";
import { compileScript, parse } from "@vue/compiler-sfc";
import { transformVueSFC } from "@vue-macros/reactivity-transform/api";
import { createRenderer, h, reactive } from "vue";

const scenario = process.argv[2];
const programsUi = scenario === "delete-programs-ui";
const catalogueUi = programsUi || scenario === "delete-many-ui";
const appIconUi = scenario === "app-icon-ui";
const appGroupsUi = scenario === "app-groups-ui";
const section = programsUi ? "apps" : "games";
const groupComponent = programsUi ? "AppsGroup" : "GamesGroup";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const savedStorage = new Map([["app-language", "en"], ["auth-token", "software-token"]]);
globalThis.localStorage = { getItem: key => savedStorage.get(key) ?? null, setItem: (key, value) => savedStorage.set(key, value), removeItem: key => savedStorage.delete(key) };
const requests = [];
const base = { category: 3, organizationId: "org", clusterId: null, locationId: null, zoneId: null, deviceId: null,
	name: "Real software", relativePath: "Games/real.exe", launchArguments: "-windowed", imageUrl: null, logoUrl: null, steamAppId: null };
let records = [{ id: "first", ...base }, { id: "second", ...base, name: "Second program" }];
if (appGroupsUi) records[1].groupIds = ["program-group", "game-group"];
if (catalogueUi) {
	records[1].groupIds = ["group"];
	records.push({ id: "keep", ...base, name: "Keep me", groupIds: ["group"] });
}
let fail = false, release;
const pending = new Promise(resolve => { release = resolve; });
globalThis.fetch = async (input, init) => {
	const request = new Request(input, init), url = new URL(request.url);
	assert.equal(url.origin, "http://central.test");
	assert.equal(request.headers.get("Authorization"), "Bearer software-token");
	const body = request.method === "POST" ? await request.json() : null;
	requests.push({ method: request.method, url, body });
	if (fail) {
		if (scenario === "network" || catalogueUi || appGroupsUi) throw new TypeError("Network failed");
		const status = ({ unauthorized: 401, forbidden: 403, "steam-error": 404, "delete-error": 500 })[scenario] || 503;
		return Response.json({ message: "Internal details must not leak" }, { status });
	}
	if (url.pathname === "/Software/Index") {
		const page = Number(url.searchParams.get("page"));
		if (scenario === "invalid-response") return Response.json({ items: records });
		const org = url.searchParams.get("organizationId");
		const category = url.searchParams.get("category");
		const filtered = records.filter(item => (!org || item.organizationId === org)
			&& (category === null || (Number(category) === 0 ? item.category === 0 : (item.category & Number(category)) === Number(category))));
		if (catalogueUi) return Response.json({ items: filtered, total: filtered.length, page: 1, pageSize: 25, pages: Number(!!filtered.length) });
		return Response.json({ items: scenario === "empty" ? [] : filtered.slice(page - 1, page), total: scenario === "empty" ? 0 : filtered.length,
			page, pages: scenario === "empty" ? 0 : filtered.length, pageSize: 1 });
	}
	if (catalogueUi && url.pathname === "/SoftwareGroup/Index") return Response.json([{ id: "group", name: "Group" }]);
	if (appGroupsUi && url.pathname === "/SoftwareGroup/Index") {
		assert.equal(url.searchParams.get("category"), "2");
		return Response.json([{ id: "program-group", name: "Program group" }, { id: "another-group", name: "Another group" }]);
	}
	if (programsUi && url.pathname === "/Software/DeletePrograms") {
		assert.equal(request.method, "POST");
		assert.deepEqual(body.softwareIds, ["first", "second"]);
		records = records.filter(item => !body.softwareIds.includes(item.id));
		return new Response(null, { status: 204 });
	}
	if (url.pathname === "/Software/Create" || url.pathname === "/Software/Update") {
		if (scenario === "duplicate") await pending;
		assert.equal(request.method, "POST");
		if (appGroupsUi) {
			assert.deepEqual(body.groupIds, []);
			assert.equal(body.groupCategory, 2);
			records[1].groupIds = ["game-group"];
			return Response.json(records[1]);
		}
		assert.deepEqual(Object.keys(body).sort(), Object.keys(base).sort());
		const id = url.searchParams.get("id");
		if (id) records = records.map(item => item.id === id ? { id, ...body } : item);
		else records.push({ id: "created", ...body });
		return Response.json(records.find(item => item.id === (id || "created")));
	}
	if (url.pathname === "/Software/Delete") {
		assert.equal(request.method, "DELETE");
		if (scenario === "delete-duplicate") await pending;
		if (scenario === "delete-many-partial" && url.searchParams.get("id") === "first" &&
			requests.filter(r => r.method === "DELETE" && r.url.searchParams.get("id") === "first").length === 1) {
			return new Response(null, { status: 503 });
		}
		records = records.filter(item => item.id !== url.searchParams.get("id"));
		return new Response(null, { status: 204 });
	}
	if (url.pathname === "/Software/LookupSteam") {
		assert.equal(request.method, "GET");
		assert.equal(url.searchParams.get("value"), "https://steamdb.info/app/123/");
		return Response.json({ steamAppId: "123", name: "Steam title", imageUrl: "https://cdn.test/cover.jpg", logoUrl: "https://cdn.test/logo.jpg" });
	}
	const map = {
		"/Organization/Index": [{ id: "org", name: "Organization" }, { id: "other", name: "Other organization" }],
		"/Cluster/Index": [{ id: "cluster", organizationId: "org", name: "Cluster" }],
		"/Location/Index": [{ id: "location", clusterId: "cluster", name: "Club" }, { id: "location2", clusterId: "cluster", name: "Club 2" }],
		"/Zone/Index": [{ id: "zone", locationId: "location", name: "Zone" }],
		"/Device/Index": [{ id: "device", locationId: "location", zoneId: "zone", fingerprint: "PC-001" }],
	};
	assert.ok(map[url.pathname], url.pathname);
	let items = map[url.pathname];
	if (url.pathname === "/Cluster/Index" && url.searchParams.get("organizationId") === "other") items = [];
	if (["/Zone/Index", "/Device/Index"].includes(url.pathname)) items = items.filter(item => item.locationId === url.searchParams.get("locationId"));
	const page = Number(url.searchParams.get("page"));
	return Response.json({ items: items.slice(page - 1, page), total: items.length, page, pages: items.length, pageSize: 1 });
};
const bundle = await rolldown({
	input: "software-test", platform: "node", external: ["vue", "vue-i18n", "vue-router", "@vueuse/core"],
	resolve: { alias: { "@": path.join(root, "src") } },
	plugins: [{
		name: "software-test",
		resolveId: id => id === "software-test" || appGroupsUi && id === "@/store/deviceCatalog" ? id : undefined,
		load(id) {
			if (id === "@/store/deviceCatalog") return `
				import { computed, reactive } from "vue";
				export const deviceCatalog = reactive({
					locationId: "", locations: [], lastOrganizationId: "",
					selectedOrganizationId: computed(() => deviceCatalog.locations.find(club => club.id === deviceCatalog.locationId)?.organizationId || deviceCatalog.lastOrganizationId),
				});
				export const useDeviceCatalogStore = () => deviceCatalog;`;
			if (appIconUi && id.endsWith("app-preview.png")) return "export default 'preview-background';";
			if (id === "software-test") return `
				export { softwareApi } from '@/api/software';
				export { createSoftwareCatalogModel } from '@/composables/useSoftwareCatalog';
				export { createSoftwareEditorModel } from '@/composables/useSoftwareEditor';
				${catalogueUi ? `export { default as CataloguePage } from '@/pages/${section}/index.vue';
					export { default as CatalogueGroup } from '@/components/${section}/${groupComponent}.vue';
					export { default as CatalogueToolbar } from '@/components/${section}/${programsUi ? "AppsToolbar" : "GamesToolbar"}.vue';
					export { deviceOperationsI18n as i18n } from '@/plugins/deviceOperationsI18n';` : ""}
				${appIconUi ? `export { default as AppMediaSettings } from '@/components/apps/AppMediaSettings.vue';
					export { deviceOperationsI18n as i18n } from '@/plugins/deviceOperationsI18n';` : ""}
				${appGroupsUi ? `export { default as Editor } from '@/components/software/CatalogSoftwareEditor.vue';
					export { deviceCatalog } from '@/store/deviceCatalog';
					export { default as AppEditForm } from '@/components/forms/AppEditForm.vue';
					export { default as AppBasicData } from '@/components/apps/AppBasicData.vue';
					export { default as SEditorGroupSelect } from '@/components/_s/editor/SEditorGroupSelect.vue';
					export { deviceOperationsI18n as i18n } from '@/plugins/deviceOperationsI18n';` : ""}
				export { configureCentralClient } from '@/../tests/central-client-test';`;
		},
		transform(code, id) {
			if (!id.endsWith(".vue")) return;
			const source = transformVueSFC(code, id)?.code ?? code;
			const compiled = compileScript(parse(source, { filename: id }).descriptor, { id: "software-test", inlineTemplate: true }).content;
			if (id.endsWith("AppsGroup.vue")) return `import { computed, ref, watch } from "vue"; import { useRouter } from "vue-router";\n${compiled}`;
			return id.endsWith("GamesGroup.vue") ? `import { watch } from "vue"; import { useRouter } from "vue-router";\n${compiled}` : compiled;
		},
	}],
});
const { output } = await bundle.generate({ format: "esm", paths: id => import.meta.resolve(id) });
await bundle.close();
const c = await import(`data:text/javascript;base64,${Buffer.from(output[0].code).toString("base64")}`);
c.configureCentralClient("http://central.test");
const editor = c.createSoftwareEditorModel();
const catalog = c.createSoftwareCatalogModel();
const writes = () => requests.filter(item => item.method !== "GET");
if (catalogueUi || appIconUi || appGroupsUi) {
	const node = (type, text = "") => ({ type, text, props: {}, style: {}, children: [], parent: null });
	const detach = target => {
		if (target.parent) target.parent.children.splice(target.parent.children.indexOf(target), 1);
		target.parent = null;
	};
	const renderer = createRenderer({
		createElement: node, createText: text => node("text", text), createComment: text => node("comment", text),
		setText: (target, text) => { target.text = text; },
		setElementText: (target, text) => { target.text = text; target.children = []; },
		parentNode: target => target.parent, nextSibling: target => target.parent?.children[target.parent.children.indexOf(target) + 1] ?? null,
		patchProp: (target, key, previous, value) => { target.props[key] = value; },
		insert(target, parent, anchor) {
			detach(target);
			target.parent = parent;
			parent.children.splice(anchor ? parent.children.indexOf(anchor) : parent.children.length, 0, target);
		},
		remove: detach,
	});
	const app = renderer.createApp(appGroupsUi ? c.Editor : appIconUi ? c.AppMediaSettings : c.CataloguePage, appIconUi
		? { catalog: true, icon: "https://cdn.test/logo.png", fallbackImage: "https://cdn.test/cover.png" }
		: undefined);
	app.use(c.i18n);
	const { routerKey, routeLocationKey } = await import("vue-router");
	const navigations = [];
	const route = reactive({ params: { id: "second" } });
	app.provide(routerKey, { push: path => navigations.push(path) });
	if (appGroupsUi) {
		app.provide(routeLocationKey, route);
		c.deviceCatalog.locationId = "active-club";
		c.deviceCatalog.locations = [{ id: "active-club", organizationId: "other" }];
		for (const name of ["AppEditForm", "AppBasicData", "SEditorGroupSelect"]) app.component(name, c[name]);
		app.component("SEditorLayout", { setup: (_, { attrs, slots }) => () => h("main", attrs, slots.form?.()) });
	}
	if (catalogueUi) app.component(groupComponent, c.CatalogueGroup);
	for (const name of ["VBtn", "VIcon", "VImg", "SBadge", "SCollapse", "SDragHandle", "VRow", "VCol", "VCard",
		"VCardText", "VCardActions", "VSpacer", "VAlert", "VProgressLinear", "VTextField", "VSelect", "VSkeletonLoader", "VSheet", "SEditorSection",
		"VForm", "VTextarea", "AppMediaSettings", "SEditorLaunchSettings", "VExpansionPanels", "VExpansionPanel", "VExpansionPanelText"]) {
		if (appGroupsUi && name === "VExpansionPanelText") {
			app.component(name, { render: () => null });
			continue;
		}
		app.component(name, { inheritAttrs: false, setup: (_, { attrs, slots }) => () => h(name, attrs, slots.default?.()) });
	}
	app.component("VDialog", { props: ["modelValue"], setup: (props, { slots }) => () => props.modelValue ? h("dialog", slots.default?.()) : null });
	if (catalogueUi) app.component(programsUi ? "AppsToolbar" : "GamesToolbar", {
		inheritAttrs: false,
		setup: (_, { attrs }) => () => h(programsUi ? "AppsToolbar" : "GamesToolbar", attrs, [h(c.CatalogueToolbar, attrs)]),
	});
	const rootNode = node("root");
	const descendants = item => [item, ...item.children.flatMap(descendants)];
	const text = item => descendants(item).filter(child => child.type !== "comment").map(child => child.text).join(" ");
	const find = predicate => descendants(rootNode).filter(predicate);
	const cards = () => find(item => item.type === "article");
	const settle = async () => { for (let i = 0; i < 10; i++) await new Promise(setImmediate); };
	const connection = reactive({ mode: "fallback" });
	app.provide("centralMode", () => connection.mode);
	fail = catalogueUi || appGroupsUi;
	app.mount(rootNode);
	try {
		if (catalogueUi || appGroupsUi) {
			await settle();
			assert.equal(find(item => item.type === "VAlert").length, 0);
			const before = requests.length;
			fail = false;
			connection.mode = "primary";
			await settle();
			const retried = requests.slice(before);
			assert.equal(retried.filter(r => r.url.pathname === "/SoftwareGroup/Index").length, 1);
			if (catalogueUi) assert.equal(retried.filter(r => r.url.pathname === "/Software/Index").length, 1);
			assert.equal(writes().length, 0);
		}
		if (catalogueUi || appGroupsUi) {
			const english = appGroupsUi ? "Application name" : programsUi ? "Add application" : "Add game";
			const russian = appGroupsUi ? "Название приложения" : programsUi ? "Добавить приложение" : "Добавить игру";
			c.i18n.global.locale.value = "en";
			await settle();
			assert.ok(text(rootNode).includes(english), english);
			c.i18n.global.locale.value = "ru";
			await settle();
			assert.ok(text(rootNode).includes(russian), russian);
			if (appGroupsUi) assert.ok(find(item => item.type === "main" && item.props.title === "Second program").length);
			else assert.ok(text(rootNode).includes("Real software"));
		}
		if (appIconUi) {
			const picker = find(item => item.type === "input" && item.props.type === "file")[0];
			assert.ok(picker, "The catalogue editor must provide a file picker");
			let clicks = 0;
			picker.click = () => { clicks++; };
			find(item => item.type === "VBtn")[0].props.onClick();
			assert.equal(clicks, 1);
			const preview = () => find(item => item.type === "VImg" && item.props.width === "77")[0].props.src;
			assert.equal(preview(), "https://cdn.test/logo.png");
			const file = new File(["image"], "icon.png", { type: "image/png" });
			picker.props.onChange({ target: { files: [file], value: "icon.png" } });
			await settle();
			assert.match(preview(), /^blob:/);
			assert.equal(find(item => item.type === "VTextField")[0].props.modelValue, "https://cdn.test/logo.png");
		} else if (appGroupsUi) {
			await settle();
			const organizationSelect = () => find(item => item.type === "VSelect"
				&& item.props.label === c.i18n.global.t("software.fields.organization"))[0]?.props;
			assert.equal(organizationSelect()?.["model-value"], "org", "The current organization must be visible in the editor");
			const select = () => find(item => item.type === "VSelect" && Array.isArray(item.props.modelValue))[0].props;
			assert.deepEqual(select().modelValue, ["program-group"]);
			const ungrouped = select().items.find(item => item.name === c.i18n.global.t("software.gameGroups.other"));
			assert.ok(ungrouped, "Ungrouped must be a selectable destination");
			select()["onUpdate:modelValue"](["program-group", ungrouped.id]);
			await settle();
			assert.deepEqual(select().modelValue, [ungrouped.id]);
			select()["onUpdate:modelValue"]([ungrouped.id, "another-group"]);
			await settle();
			assert.deepEqual(select().modelValue, ["another-group"]);
			select()["onUpdate:modelValue"](["another-group", ungrouped.id]);
			await settle();
			const form = find(item => item.type === "VForm")[0];
			await form.props.onSubmit({ valid: true, preventDefault() {} });
			await settle();
			assert.deepEqual(writes().map(write => write.url.pathname), ["/Software/Update"]);
			assert.equal(writes()[0].body.organizationId, "org");
			assert.deepEqual(navigations, ["/apps"]);
			assert.ok(!requests.some(({ url }) => url.pathname === "/Cluster/Index" && url.searchParams.get("organizationId") === "other"));
			route.params.id = "new";
			await settle();
			assert.ok(requests.some(({ url }) => url.pathname === "/Cluster/Index" && url.searchParams.get("organizationId") === "other"),
				"The new program should load the selected club's organization scope");
			assert.equal(writes().length, 1);
			route.params.id = "second";
			c.deviceCatalog.lastOrganizationId = "other";
			c.deviceCatalog.locations = [];
			c.deviceCatalog.locationId = "";
			await settle();
			route.params.id = "new";
			await settle();
			assert.equal(organizationSelect()?.["model-value"], "other", "Leaving the devices page must preserve the default organization");
			route.params.id = "second";
			c.deviceCatalog.lastOrganizationId = "";
			c.deviceCatalog.locationId = "active-club";
			c.deviceCatalog.locations = [];
			await settle();
			route.params.id = "new";
			await settle();
			const scopeRequests = requests.filter(({ url }) => url.pathname === "/Cluster/Index").length;
			c.deviceCatalog.locations = [{ id: "active-club", organizationId: "other" }];
			await settle();
			assert.deepEqual(requests.filter(({ url }) => url.pathname === "/Cluster/Index").slice(scopeRequests)
				.map(({ url }) => url.searchParams.get("organizationId")), ["other"]);
		} else {
			await settle();
			assert.equal(cards().length, 3);
			if (programsUi) {
				find(item => item.type === "AppsToolbar")[0].props.onCreateApp();
				await settle();
				assert.equal(writes().length, 0);
				assert.deepEqual(navigations, []);
				const draft = cards().find(item => text(item).includes(c.i18n.global.t("software.programGroups.newApp")));
				assert.ok(draft, "Create adds a draft card");
				draft.props.onDblclick();
				assert.deepEqual(navigations, ["/apps/new"]);
				draft.props.onClick({});
				await settle();
				find(item => item.type === "VBtn" && item.props["aria-label"] === c.i18n.global.t("software.actions.deleteSelectedPrograms")
					&& !item.props.disabled)[0].props.onClick();
				await settle();
				assert.equal(cards().length, 3);
				assert.equal(writes().length, 0);
			}
			cards().find(item => text(item).includes("Real software")).props.onClick({});
			cards().find(item => text(item).includes("Second program")).props.onClick({ ctrlKey: true });
			await settle();
			assert.equal(cards().filter(item => item.props.class.includes(`${section}-group__card--selected`)).length, 2);
			const trashLabel = c.i18n.global.t(programsUi ? "software.actions.deleteSelectedPrograms" : "software.actions.deleteSelectedGames");
			const trash = find(item => item.type === "VBtn" && item.props["aria-label"] === trashLabel)[0];
			assert.equal(trash.props.disabled, false);
			trash.props.onClick();
			await settle();
			assert.equal(writes().length, 0);
			const dialog = find(item => item.type === "dialog")[0];
			const description = programsUi ? "software.deleteProgramsDescription" : "software.deleteManyDescription";
			assert.ok(text(dialog).includes(c.i18n.global.t(description, { count: 2 })));
			await descendants(dialog).find(item => item.type === "VBtn" && item.props.color === "error").props.onClick();
			await settle();
			if (programsUi) assert.deepEqual(writes().map(write => write.url.pathname), ["/Software/DeletePrograms"]);
			else assert.deepEqual(writes().map(write => write.url.searchParams.get("id")), ["first", "second"]);
			assert.deepEqual(records.map(item => item.id), ["keep"]);
			assert.equal(cards().length, 1);
			assert.ok(text(cards()[0]).includes("Keep me"));
		}
	} finally { app.unmount(); }
} else if (["delete-many", "delete-many-partial"].includes(scenario)) {
	const selected = [...records];
	catalog.askDelete([...selected, selected[0]]);
	assert.deepEqual(catalog.state.deleteTargets.map(item => item.id), ["first", "second"]);
	catalog.cancelDelete();
	assert.deepEqual(catalog.state.deleteTargets, []);
	assert.equal(writes().length, 0);
	catalog.askDelete(selected);
	const ids = await catalog.remove();
	assert.deepEqual(writes().map(write => write.url.searchParams.get("id")), ["first", "second"]);
	if (scenario === "delete-many-partial") {
		assert.deepEqual(ids, ["second"]);
		assert.deepEqual(catalog.state.items.map(item => item.id), ["first"]);
		assert.deepEqual(catalog.state.deleteTargets.map(item => item.id), ["first"]);
		assert.ok(catalog.state.deleteError);
		assert.deepEqual(await catalog.remove(), ["first"]);
		assert.deepEqual(writes().map(write => write.url.searchParams.get("id")), ["first", "second", "first"]);
	} else {
		assert.deepEqual(ids, ["first", "second"]);
	}
	assert.deepEqual(catalog.state.items, []);
	assert.equal(catalog.state.deleteTarget, null);
	assert.equal(catalog.state.deleteError, "");
} else if (["catalog", "empty", "http-error", "network", "retry", "unauthorized", "forbidden", "invalid-response", "pagination", "delete", "delete-error", "delete-duplicate"].includes(scenario)) {
	if (["http-error", "network", "retry", "unauthorized", "forbidden"].includes(scenario)) fail = true;
	await catalog.load();
	if (fail || scenario === "invalid-response") {
		assert.equal(catalog.state.items.length, 0); assert.ok(catalog.state.error);
		assert.ok(!catalog.state.error.includes("Internal"));
		if (["unauthorized", "forbidden", "network"].includes(scenario)) assert.equal(catalog.state.error, `software.errors.${scenario}`);
		if (scenario === "retry") { fail = false; await catalog.load(); assert.equal(catalog.state.items[0].id, "first"); assert.equal(catalog.state.error, ""); }
	} else if (scenario === "empty") assert.equal(catalog.state.items.length, 0);
	else if (scenario === "pagination") {
		await catalog.load("org", 2); assert.equal(catalog.state.items[0].id, "second");
		const query = requests.at(-1).url.searchParams; assert.equal(query.get("organizationId"), "org"); assert.equal(query.get("page"), "2");
		await catalog.load("other", 1); assert.equal(catalog.state.items.length, 0);
	} else if (scenario.startsWith("delete")) {
		await catalog.load("org", 2); const selected = catalog.state.items[0]; catalog.askDelete(selected); assert.equal(writes().length, 0);
		catalog.cancelDelete(); assert.equal(catalog.state.deleteTarget, null);
		catalog.askDelete(selected); if (scenario === "delete-error") fail = true;
		const action = catalog.remove(); if (scenario === "delete-duplicate") { await catalog.remove(); release(); }
		await action;
		assert.equal(writes().length, 1); assert.equal(writes()[0].url.searchParams.get("id"), "second");
		if (fail) { assert.ok(catalog.state.deleteError); assert.equal(catalog.state.deleteTarget.id, "second"); }
		else { assert.equal(catalog.state.page, 1); assert.equal(catalog.state.organizationId, "org"); assert.equal(catalog.state.items[0].id, "first"); }
	} else assert.equal(catalog.state.items[0].name, base.name);
} else if (scenario === "program-no-organization") {
	const model = c.createSoftwareEditorModel(c.softwareApi, 2);
	await model.open("new");
	Object.assign(model.state.form, { name: "Program", relativePath: "program.exe" });
	assert.equal(await model.save(), null);
	assert.equal(model.state.error, "software.validation.organization");
	assert.equal(writes().length, 0);
	await model.changeOrganization("org");
	const saved = await model.save();
	assert.equal(saved?.id, "created");
	assert.deepEqual(writes().map(write => write.url.pathname), ["/Software/Create"]);
	assert.equal(writes()[0].body.organizationId, "org");
	await model.open(saved.id);
	assert.equal(model.state.form.organizationId, "org");
	assert.equal(model.state.form.name, "Program");
	model.dispose();
} else if (scenario.startsWith("category-")) {
	const model = c.createSoftwareEditorModel(c.softwareApi, 2);
	await model.open(scenario === "category-default" ? "new" : "second");
	if (scenario === "category-default") { assert.equal(model.state.form.category, 2); await model.changeOrganization("org"); Object.assign(model.state.form, base, { category: 2 }); }
	else assert.equal(model.state.form.category, 3);
	if (scenario === "category-invalid") {
		model.state.form.category = 4; assert.equal(await model.save(), null); assert.equal(writes().length, 0); assert.equal(model.state.error, "software.validation.category");
	} else {
		for (const category of scenario === "category-default" ? [2] : [0, 1, 2, 3]) {
			model.state.form.category = category; const saved = await model.save(); assert.ok(saved?.id);
			assert.equal(writes().at(-1).body.category, category);
			await model.open(saved.id); assert.equal(model.state.form.category, category);
		}
	}
	model.dispose();
} else {
	await editor.open(["create", "validation", "duplicate", "scope"].includes(scenario) ? "new" : scenario === "missing" ? "missing" : "second");
	if (scenario === "missing") { assert.equal(editor.state.ready, false); assert.equal(editor.state.error, "software.errors.notFound"); assert.equal(editor.state.form.name, ""); }
	else if (scenario === "detail") {
		assert.equal(editor.state.form.name, "Second program"); assert.equal(editor.state.form.relativePath, base.relativePath);
		assert.ok(requests.filter(r => r.url.pathname === "/Software/Index").some(r => r.url.searchParams.get("page") === "2"));
		assert.equal(requests.find(r => r.url.pathname === "/Software/Index").url.searchParams.get("pageSize"), "100");
		assert.equal(editor.state.organizations.length, 2);
	} else if (scenario === "scope") {
		await editor.changeOrganization("org"); assert.equal(editor.state.scope.locations.length, 2);
		editor.changeCluster("cluster"); editor.changeLocation("location"); editor.changeZone("zone"); editor.state.form.deviceId = "device";
		editor.changeLocation("location2"); assert.equal(editor.state.form.zoneId, null); assert.equal(editor.state.form.deviceId, null); assert.equal(editor.devices.value.length, 0);
		await editor.changeOrganization("other"); assert.equal(editor.state.form.clusterId, null); assert.equal(editor.state.form.locationId, null); assert.equal(editor.state.scope.clusters.length, 0);
	} else if (scenario.startsWith("steam")) {
		editor.state.steamValue = "https://steamdb.info/app/123/"; if (scenario === "steam-error") fail = true;
		await editor.lookupSteam(); assert.equal(editor.state.form.relativePath, base.relativePath);
		if (fail) { assert.equal(editor.state.form.name, "Second program"); assert.ok(editor.state.steamError); }
		else { assert.equal(editor.state.form.name, "Steam title"); assert.equal(editor.state.form.imageUrl, "https://cdn.test/cover.jpg"); assert.equal(editor.state.form.steamAppId, "123"); }
	} else {
		if (["create", "validation", "duplicate"].includes(scenario)) { await editor.changeOrganization("org"); Object.assign(editor.state.form, base); }
		editor.state.form.name = "  Edited software  ";
		Object.assign(editor.state.form, { description: "Unsupported", group: "fake", paths: ["extra.exe"], runAsAdministrator: true });
		if (scenario === "validation") {
			for (const field of ["name", "relativePath", "organizationId"]) { const old = editor.state.form[field]; editor.state.form[field] = "";
				assert.equal(await editor.save(), null); assert.ok(editor.state.error); assert.equal(writes().length, 0); editor.state.form[field] = old; }
			editor.state.form.deviceId = "foreign"; assert.equal(await editor.save(), null); assert.equal(writes().length, 0);
		} else if (scenario === "save-error") {
			fail = true; assert.equal(await editor.save(), null); assert.equal(editor.state.form.name, "  Edited software  "); assert.ok(editor.state.error);
		} else {
			const action = editor.save(); if (scenario === "duplicate") { await editor.save(); release(); } const saved = await action;
			assert.ok(saved?.id); assert.equal(writes().length, 1); assert.equal(writes()[0].body.name, "Edited software");
			assert.equal(writes()[0].url.pathname, scenario === "create" || scenario === "duplicate" ? "/Software/Create" : "/Software/Update");
			const reloaded = await c.softwareApi.getSoftware(saved.id); assert.equal(reloaded.name, "Edited software");
		}
	}
}
catalog.dispose(); editor.dispose();
console.log(`PASS software_${scenario}`);

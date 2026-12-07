import assert from "node:assert/strict";
import path from "node:path";
import { rolldown } from "rolldown";

const bundle = await rolldown({
	input: "catalogs-test",
	external: ["vue", "vue-i18n", "pinia"],
	resolve: { alias: { "@": path.resolve("src") } },
	plugins: [{
		name: "catalogs-test",
		resolveId: id => id === "catalogs-test" ? id : undefined,
		load: id => id === "catalogs-test" ? `
			export { client } from "@/client/client.gen";
			export { getSessionIndex } from "@/client/sdk.gen";
			export { allPages, devicesApi } from "@/api/devices";
			export { useClientsCatalog } from "@/composables/useClientsCatalog";
			export { useClientDeposit } from "@/composables/useClientDeposit";
			export { createSoftwareCatalogModel } from "@/composables/useSoftwareCatalog";
			export { createSoftwareEditorModel } from "@/composables/useSoftwareEditor";
			export * from "@/helpers/gameGroups";
			export { softwareApi } from "@/api/software";
			export { createTariffEditorModel } from "@/composables/useTariffEditor";
		` : undefined,
	}],
});
const { output } = await bundle.generate({ format: "esm", paths: id => import.meta.resolve(id) });
await bundle.close();
const { client, getSessionIndex, allPages, devicesApi, useClientsCatalog, useClientDeposit, createSoftwareCatalogModel, createSoftwareEditorModel,
	createTariffEditorModel, softwareApi, groupGames, groupPrograms } =
	await import(`data:text/javascript;base64,${Buffer.from(output[0].code).toString("base64")}`);
const operator = { id: "operator", userName: "Operator", phone: "9000000000", balance: 12, isPhoneConfirmed: true };
const savedGame = { id: "game", name: "Example", relativePath: "Games/game.exe", organizationId: "org", locationId: "club", category: 1 };
const savedProgram = { id: "program", name: "Example program", relativePath: "Apps/program.exe", organizationId: "org",
	category: 2, logoUrl: "https://cdn.test/logo.png", imageUrl: "https://cdn.test/cover.png" };
const softwareGroups = [{ id: "lan", name: "LAN", category: 1 }, { id: "tools", name: "Tools", category: 2 }];
const tariff = { id: "tariff", name: "Night", duration: "01:00:00", price: 180, organizationId: "org" };
const page = (items, number, size) => ({ items, page: number, pageSize: size, total: items.length, pages: Math.ceil(items.length / size) });
const calls = [];
client.setConfig({ baseUrl: "http://central.test", fetch: async request => {
	const url = new URL(request.url);
	assert.equal(url.origin, "http://central.test");
	const body = request.body ? await request.json() : null;
	calls.push({ url, method: request.method, body });
	const size = Number(url.searchParams.get("pageSize")) || 100, number = Number(url.searchParams.get("page")) || 1;
	const data = items => Response.json(page(items, number, size));
	switch (url.pathname) {
		case "/Users/Index": return data([operator]);
		case "/Users/DepositBalance":
			operator.balance += body.amount;
			return Response.json(operator);
		case "/Organization/Index": return data([{ id: "org", name: "Club organization" }]);
		case "/Cluster/Index": return data([{ id: "cluster", name: "Cluster" }]);
		case "/Location/Index": return data([{ id: "club", name: "Club" }, { id: "second-club", name: "Another club" }]);
		case "/Zone/Index": return data([]);
		case "/Device/Index": return data([{ id: "pc", locationId: url.searchParams.get("locationId") }]);
		case "/Session/Index": return Response.json({ items: [{ id: `session-${number}` }], pages: 2 });
		case "/Software/Index": {
			const category = url.searchParams.get("category");
			return data(category === "2" ? [savedProgram] : category === "1" ? [savedGame] : [savedGame, savedProgram]);
		}
		case "/Software/LookupSteam": return Response.json({ name: "Steam title", steamAppId: "123", imageUrl: "https://cdn.test/game.jpg" });
		case "/Software/Create": return Response.json({ id: "new", ...body });
		case "/Software/Update": return Response.json({ id: url.searchParams.get("id"), ...body });
		case "/Software/Delete": return new Response(null, { status: 204 });
		case "/SoftwareGroup/Index": return Response.json(softwareGroups.filter(group => group.category === Number(url.searchParams.get("category"))));
		case "/SoftwareGroup/Create": {
			const group = { id: body.category === 1 ? "shooter" : "program-group", ...body };
			softwareGroups.push(group);
			return Response.json(group);
		}
		case "/SoftwareGroup/Update": {
			const group = softwareGroups.find(item => item.id === url.searchParams.get("id"));
			Object.assign(group, body);
			return Response.json(group);
		}
		case "/SoftwareGroup/MoveGames": {
			assert.deepEqual(body.softwareIds, [savedGame.id]);
			savedGame.groupIds = body.groupId ? [body.groupId] : [];
			return new Response(null, { status: 204 });
		}
		case "/SoftwareGroup/MovePrograms": {
			assert.deepEqual(body.softwareIds, [savedProgram.id]);
			savedProgram.groupIds = body.groupId ? [body.groupId] : [];
			return new Response(null, { status: 204 });
		}
		case "/Tariff/Index": return data([tariff]);
		case "/Tariff/Update": return Response.json({ ...tariff, ...body });
		case "/Tariff/Schedule": return Response.json(body || { enabled: false, weekdays: [] });
		default: assert.fail(url.pathname);
	}
} });

const clients = useClientsCatalog();
await clients.load({ sortBy: "" });
assert.equal(calls.at(-1).url.searchParams.has("sortBy"), false);
await clients.load({ sortBy: "balance", sortDirection: "desc" });
assert.equal(calls.at(-1).url.searchParams.get("sortBy"), "balance");
assert.equal(calls.at(-1).url.searchParams.get("sortDirection"), "desc");
await clients.load({ search: " Operator ", pageSize: 16 });
assert.deepEqual(clients.state.users.map(user => user.id), ["operator"]);
assert.equal(calls.at(-1).url.searchParams.get("search"), "Operator");
const deposit = useClientDeposit();
deposit.open(clients.state.users[0]);
deposit.state.amount = "0,00";
assert.equal(await deposit.submit(), false);
assert.equal(calls.at(-1).url.pathname, "/Users/Index");
deposit.state.amount = "10,25";
assert.equal(await deposit.submit(), true);
assert.deepEqual(calls.at(-1).body, { amount: 10.25 });
assert.equal(calls.at(-1).url.searchParams.get("id"), "operator");
await clients.load();
assert.equal(clients.state.users[0].balance, 22.25);

const games = createSoftwareCatalogModel(undefined, 1);
await games.load();
assert.equal(calls.at(-1).url.searchParams.get("category"), "1");
assert.equal(games.state.items[0].id, "game");
const apps = createSoftwareCatalogModel(undefined, 2);
await apps.load();
assert.equal(calls.at(-1).url.searchParams.get("category"), "2");
assert.deepEqual(apps.state.items.map(app => app.id), [savedProgram.id]);
const software = createSoftwareEditorModel(undefined, 1);
await software.open("new", { fixedScope: true });
assert.equal(software.state.form.organizationId, "org");
software.state.steamValue = "https://store.steampowered.com/app/123/";
software.state.form.relativePath = "Games/main.exe";
const match = await softwareApi.lookupSteam("Dota 2", new AbortController().signal);
assert.equal(calls.at(-1).url.searchParams.get("value"), "Dota 2");
assert.equal(software.state.form.name, "");
software.importSteam(match);
assert.equal(software.state.form.name, "Steam title");
await software.lookupSteam();
assert.equal(calls.at(-1).url.pathname, "/Software/LookupSteam");
assert.equal(software.state.form.imageUrl, "https://cdn.test/game.jpg");
assert.equal((await software.save()).id, "new");
assert.equal(calls.at(-1).body.relativePath, "Games/main.exe");
assert.equal(calls.at(-1).body.steamAppId, "123");
assert.equal(Object.hasOwn(calls.at(-1).body, "groupIds"), false);
assert.equal((await softwareApi.saveGroup("Шутеры", null, 1)).category, 1);
assert.equal((await softwareApi.saveGroup("Шутеры", null, 2)).category, 2);
assert.equal((await softwareApi.saveGroup("LAN Party", "lan", 1)).name, "LAN Party");
const definitions = await softwareApi.getGroups(1);
assert.deepEqual(definitions.map(group => group.name), ["LAN Party", "Шутеры"]);
await softwareApi.moveGames([savedGame.id], "shooter");
await games.load();
const draftGame = { id: "new", name: "Новая игра", draft: true };
const groupedGames = groupGames([...games.state.items, draftGame], definitions, "Без группы");
assert.deepEqual(groupedGames.map(group => [group.id, group.games.map(game => game.id)]), [
	["other", ["new"]], ["lan", []], ["shooter", ["game"]],
]);
await software.open("game", { fixedScope: true, organizationId: "other-org" });
assert.deepEqual(software.state.form.groupIds, ["shooter"]);
software.state.form.name = "Renamed";
await software.save(["lan", "shooter"], 1);
assert.equal(calls.at(-1).url.pathname, "/Software/Update");
assert.equal(calls.at(-1).url.searchParams.get("id"), "game");
assert.equal(calls.at(-1).body.organizationId, "org");
assert.equal(calls.at(-1).body.locationId, "club");
assert.deepEqual(calls.at(-1).body.groupIds, ["lan", "shooter"]);
assert.equal(calls.at(-1).body.groupCategory, 1);
await softwareApi.moveGames([savedGame.id], null);
assert.deepEqual(groupGames([savedGame], definitions, "Без группы")[0].games.map(game => game.id), [savedGame.id]);
const programGroups = await softwareApi.getGroups(2);
assert.deepEqual(programGroups.map(group => group.id), ["tools", "program-group"]);
await softwareApi.movePrograms([savedProgram.id], "tools");
await apps.load();
const groupedPrograms = groupPrograms(apps.state.items, programGroups, "Без группы");
assert.deepEqual(groupedPrograms.map(group => [group.id, group.apps.map(app => app.id)]), [
	["other", []], ["tools", [savedProgram.id]], ["program-group", []],
]);
assert.equal(groupedPrograms[1].apps[0].img, savedProgram.logoUrl);
const programEditor = createSoftwareEditorModel(undefined, 2);
await programEditor.open(savedProgram.id);
assert.deepEqual(programEditor.state.form.groupIds, ["tools"]);
assert.ok(await programEditor.save(["tools", "program-group"], 2));
assert.deepEqual(calls.at(-1).body.groupIds, ["tools", "program-group"]);
assert.equal(calls.at(-1).body.groupCategory, 2);
await softwareApi.movePrograms([savedProgram.id], null);
assert.deepEqual(groupPrograms([savedProgram], programGroups, "Без группы")[0].apps.map(app => app.id), [savedProgram.id]);
const organizations = [{ id: "org" }, { id: "second-org" }];
const gameEditor = createSoftwareEditorModel({ getOrganizations: async () => organizations }, 1);
await gameEditor.open("new", { fixedScope: true, organizationId: "second-org" });
assert.equal(gameEditor.state.form.organizationId, "second-org");
await gameEditor.open("new", { fixedScope: true });
assert.equal(gameEditor.state.form.organizationId, "");
await gameEditor.changeOrganization("org");
assert.equal(gameEditor.state.form.organizationId, "org");
assert.equal(gameEditor.state.scopeError, "");
games.askDelete(savedGame);
await games.remove();
assert.ok(calls.some(({ url, method }) => url.pathname === "/Software/Delete" && method === "DELETE"));

const rates = createTariffEditorModel();
await rates.open(tariff);
assert.equal(rates.state.ready, true);
rates.state.form.price = "225";
rates.state.form.enabled = true;
rates.state.form.weekdays = [1, 5];
await rates.save();
assert.ok(calls.some(({ url, body }) => url.pathname === "/Tariff/Update" && body.price === 225));
assert.deepEqual(calls.at(-1).body, { enabled: true, weekdays: [1, 5] });
assert.equal(calls.at(-1).url.pathname, "/Tariff/Schedule");
assert.deepEqual((await allPages(getSessionIndex)).map(item => item.id), ["session-1", "session-2"]);
const clubs = await devicesApi.locations();
const diagnosticDevices = (await Promise.all(clubs.map(club => devicesApi.devices(club.id)))).flat();
assert.deepEqual(diagnosticDevices.map(device => device.locationId), ["club", "second-club"]);
console.log("PASS clients, software, tariffs and diagnostic catalog requests");

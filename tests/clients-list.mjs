import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { rolldown } from "rolldown";
import { compileScript, parse } from "@vue/compiler-sfc";
import { createRenderer, h, ref } from "vue";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const scenario=process.argv[2];
const actionsUi = scenario === "actions-ui";
globalThis.localStorage={getItem:key=>key==="app-language"?"en":key==="auth-token"?"test-client-token":null};
const users=Array.from({length:65},(_,index)=>({id:`user-${index}`,userName:`Player ${String(index).padStart(2,"0")}`,phone:`900123${String(index).padStart(4,"0")}`,email:index===0?null:`player${index}@example.test`,balance:index===0?0:index*2.5,isPhoneConfirmed:index%2===0}));
users[32].userName="Remote Alice";
const requests=[],deposits=[];
let afterDeposit=false,releaseDeposit;
const depositPending=new Promise(resolve=>{releaseDeposit=resolve});
let release;const pending=new Promise(resolve=>{release=resolve});
let failed=["http-error","network-error","retry","page-error"].includes(scenario);
const delayed=[];
globalThis.fetch=async(input,init)=>{
 const request=new Request(input,init),url=new URL(request.url);requests.push(url);
 assert.equal(url.origin,"http://central.test");
 if(url.pathname==="/Users/DepositBalance"){
  requests.pop();assert.equal(request.method,"POST");assert.equal(request.headers.get("Authorization"),"Bearer test-client-token");
  const body=await request.json();deposits.push({id:url.searchParams.get("id"),body});
  if(scenario==="deposit-duplicate")await depositPending;
  if(scenario==="deposit-network")throw new TypeError("Connection lost");
  if(["deposit-error","deposit-locale","deposit-not-found","deposit-unauthorized","deposit-forbidden","deposit-unknown"].includes(scenario)){
   const status={"deposit-not-found":404,"deposit-unauthorized":401,"deposit-forbidden":403,"deposit-unknown":500}[scenario]||400;
   return Response.json({message:status===404?"Auth.UserNotFound":status===400?"Auth.DepositPositive":"Internal secret details"},{status});
  }
  const user=users.find(u=>u.id===url.searchParams.get("id"));assert.ok(user);user.balance+=body.amount;afterDeposit=true;return Response.json(user);
 }
 assert.equal(url.pathname,"/Users/Index");assert.equal(request.method,"GET");
 assert.equal(request.headers.get("Authorization"),"Bearer test-client-token");
 await pending;
 const page=Number(url.searchParams.get("page")),pageSize=Number(url.searchParams.get("pageSize")),search=url.searchParams.get("search")||"";
 if(scenario==="deposit-refresh-error"&&afterDeposit)return Response.json({message:"Read failed"},{status:503});
 if(scenario==="network-error"&&failed)throw new TypeError("Network failure");
 if(failed&&(scenario!=="page-error"||page===2))return Response.json({message:"Internal failure details"},{status:503});
 if(scenario==="invalid-response")return Response.json({items:users});
 let filtered=scenario==="empty"?[]:users.filter(u=>[u.userName,u.phone,u.email].some(value=>value?.toLowerCase().includes(search.toLowerCase())));

 const sortBy=url.searchParams.get("sortBy"),direction=url.searchParams.get("sortDirection")==="desc"?-1:1;
 const key=sortBy==="balance"?"balance":sortBy==="email"?"email":sortBy==="phone"?"phone":"userName";
 filtered.sort((a,b)=>typeof a[key]==="number"?(a[key]-b[key])*direction:String(a[key]??"").localeCompare(String(b[key]??""),"en")*direction);
 const pages=Math.ceil(filtered.length/pageSize),actualPage=Math.min(Math.max(1,page),Math.max(1,pages));
 const response=()=>Response.json({items:filtered.slice((actualPage-1)*pageSize,actualPage*pageSize),total:filtered.length,page:actualPage,pageSize,pages});
 if(["stale-search","dispose"].includes(scenario)&&search==="Slow")return new Promise(resolve=>delayed.push(()=>resolve(response())));
 return response();
};
const bundle = await rolldown({
	input: "clients-test",
	external: ["vue", "vue-i18n"],
	resolve: { alias: { "@": path.join(root, "src") } },
	plugins: [{
		name: "clients-test",
		resolveId: id => id === "clients-test" ? id : undefined,
		load: id => id === "clients-test" ? `
			export { configureCentralClient } from "@/../tests/central-client-test";
			export { useClientsCatalog } from "@/composables/useClientsCatalog";
			export { useClientDeposit } from "@/composables/useClientDeposit";
			${actionsUi ? `export { default as ClientsList } from "@/components/clients/ClientsList.vue";
				export { default as ClientsToolbar } from "@/components/clients/ClientsToolbar.vue";
				export { deviceOperationsI18n as i18n } from "@/plugins/deviceOperationsI18n";` : ""}
		` : undefined,
		transform(code, id) {
			if (id.endsWith(".vue")) return compileScript(parse(code, { filename: id }).descriptor, { id, inlineTemplate: true }).content;
		},
	}],
});
const { output } = await bundle.generate({ format: "esm", paths: id => import.meta.resolve(id) });
await bundle.close();
const { configureCentralClient, useClientsCatalog, useClientDeposit, ClientsList, ClientsToolbar, i18n } =
	await import(`data:text/javascript;base64,${Buffer.from(output[0].code).toString("base64")}`);
configureCentralClient("http://central.test");
const catalog = useClientsCatalog();
const refresh = options => catalog.load({ page: 1, pageSize: 16, sortBy: "", ...options });
const initial = refresh();
assert.equal(catalog.state.loading, true);
assert.deepEqual(catalog.state.users, []);
release();
await initial;
assert.equal(catalog.state.loading, false);
assert.equal(requests[0].searchParams.get("pageSize"), "16");
assert.equal(requests[0].searchParams.has("sortBy"), false);

if (actionsUi) {
	const node = (type, text = "") => ({ type, text, props: {}, children: [] });
	const renderer = createRenderer({
		createElement: node, createText: text => node("text", text), createComment: text => node("comment", text),
		setText: (item, text) => { item.text = text; },
		setElementText: (item, text) => { item.text = text; item.children = []; },
		patchProp: (item, key, _, value) => { item.props[key] = value; },
		parentNode: item => item.parent,
		nextSibling: item => item.parent?.children[item.parent.children.indexOf(item) + 1],
		insert(item, parent, anchor) {
			item.parent = parent;
			parent.children.splice(anchor ? parent.children.indexOf(anchor) : parent.children.length, 0, item);
		},
		remove(item) { item.parent.children.splice(item.parent.children.indexOf(item), 1); },
	});
	const app = renderer.createApp(ClientsList);
	const mode = ref("offline");
	app.provide("centralMode", () => mode.value);
	app.use(i18n);
	app.component("ClientsToolbar", ClientsToolbar);
	for (const name of ["VBtn", "VIcon", "VAlert", "SBadge", "SSearchBar", "SStatus", "ClientBalanceDialog"]) {
		app.component(name, { inheritAttrs: false, setup: (_, { attrs, slots }) => () => h(name, attrs, slots.default?.()) });
	}
	app.component("SDataTable", { inheritAttrs: false, setup: (_, { attrs, slots }) => () => h("table", attrs, [
		...attrs.rows.slice(0, 2).flatMap(row => slots["cell-status"]({ value: row.status })),
		...slots.footer({ page: 1, totalPages: 5, setPage() {}, previousPage() {}, nextPage() {} }),
	]) });
	const view = node("root");
	const find = (type, item = view) => [...(item.type === type ? [item] : []), ...item.children.flatMap(child => find(type, child))];
	const addButton = () => find("VBtn").find(item => item.children.some(child => child.text.includes(i18n.global.t("clients.addToGroup"))));
	const settle = async () => { for (let i = 0; i < 10; i++) await new Promise(setImmediate); };
	app.mount(view);
	try {
		await settle();
		assert.equal(addButton(), undefined);
		const before = requests.length;
		mode.value = "fallback";
		await settle();
		assert.equal(requests.length, before);
		mode.value = "primary";
		await settle();
		assert.equal(requests.length, before + 1);
		const table = find("table")[0];
		table.props["onUpdate:modelValue"]([table.props.rows[0]]);
		await settle();
		const button = addButton();
		assert.ok(button);
		assert.equal(button.props.disabled, undefined);
		const requestCount = requests.length;
		button.props.onClick();
		await settle();
		const notice = find("VAlert").find(item => item.children.some(child => child.text === i18n.global.t("clients.addToGroupUnavailable")));
		assert.ok(notice);
		assert.equal(requests.length, requestCount);
		notice.props["onClick:close"]();
		await settle();
		assert.equal(find("VAlert").length, 0);
		assert.deepEqual(find("SStatus").map(item => [item.props.label, item.props.tone]), [["Активен", "success"], ["Активен", "success"]]);
		assert.equal(table.props.rows[1].deposit.label, "2,50");
		i18n.global.locale.value = "en";
		await settle();
		assert.equal(table.props.rows[1].deposit.label, "2.50");
		assert.equal(table.props.columns.find(column => column.key === "deposit").label, "Deposit");
		assert.deepEqual(find("SStatus").map(item => item.props.label), ["Active", "Active"]);
		assert.ok(addButton(), "Changing language should preserve the selected client");
		assert.ok(find("VBtn").some(item => item.props["aria-label"] === "Next page"));
		assert.ok(find("VBtn").some(item => item.props["aria-label"] === "Page 1" && item.props["aria-current"] === "page"));
		assert.equal(requests.length, requestCount);
	} finally { app.unmount(); }
} else if (["http-error", "network-error", "retry", "invalid-response"].includes(scenario)) {
	assert.equal(catalog.state.errorKey, "clients.errors.load");
	assert.deepEqual(catalog.state.users, []);
	if (scenario === "retry") {
		failed = false;
		await refresh();
		assert.equal(catalog.state.users.length, 16);
		assert.equal(catalog.state.errorKey, "");
	}
} else if (scenario === "empty") {
	assert.equal(catalog.state.total, 0);
	assert.deepEqual(catalog.state.users, []);
} else if (scenario.startsWith("deposit-")) {
	const deposit = useClientDeposit();
	const user = catalog.state.users[0];
	deposit.open(user);
	if (scenario === "deposit-cancel") {
		deposit.close();
		assert.equal(await deposit.submit(), false);
		assert.deepEqual(deposits, []);
	} else if (scenario === "deposit-validation") {
		for (const value of ["", "0", "-5", "abc", "1.234", "Infinity", "1e4"]) {
			deposit.state.amount = value;
			assert.equal(await deposit.submit(), false);
			assert.equal(deposit.state.errorKey, "clients.deposit.invalidAmount");
		}
		assert.deepEqual(deposits, []);
	} else {
		deposit.state.amount = "125,50";
		const saving = deposit.submit();
		if (scenario === "deposit-duplicate") {
			assert.equal(await deposit.submit(), false);
			deposit.close();
			assert.equal(deposit.state.target.id, user.id);
			releaseDeposit();
		}
		const saved = await saving;
		assert.deepEqual(deposits, [{ id: user.id, body: { amount: 125.5 } }]);
		const errors = { "deposit-error": "failed", "deposit-unknown": "failed", "deposit-not-found": "failed",
			"deposit-unauthorized": "unauthorized", "deposit-forbidden": "forbidden", "deposit-network": "uncertain" };
		if (errors[scenario]) {
			assert.equal(saved, false);
			assert.equal(deposit.state.errorKey, `clients.deposit.${errors[scenario]}`);
			assert.equal(deposit.state.target.id, user.id);
			assert.equal(deposit.state.amount, "125,50");
		} else {
			assert.equal(saved, true);
			assert.equal(deposit.state.target, null);
			await refresh();
			if (scenario === "deposit-refresh-error") {
				assert.equal(catalog.state.errorKey, "clients.errors.load");
				assert.equal(deposit.state.successName, user.userName);
			} else assert.equal(catalog.state.users.find(value => value.id === user.id).balance, user.balance + 125.5);
		}
	}
	deposit.dispose();
} else if (["stale-search", "dispose"].includes(scenario)) {
	const stale = refresh({ search: "Slow" });
	for (let attempt = 0; attempt < 20 && !delayed.length; attempt++) await new Promise(setImmediate);
	assert.equal(delayed.length, 1, "The stale search must reach the API before the next request");
	if (scenario === "dispose") catalog.dispose();
	else await refresh({ search: "Remote" });
	delayed.shift()();
	await stale;
	assert.deepEqual(catalog.state.users.map(user => user.userName), scenario === "dispose" ? [] : ["Remote Alice"]);
} else {
	assert.equal(catalog.state.total, 65);
	assert.equal(catalog.state.users.length, 16);
	assert.equal(catalog.state.users[0].userName, "Player 00");
	assert.equal(requests.length, 1);
	switch (scenario) {
		case "data": break;
		case "pagination":
		case "page-error":
		case "last-page": {
			const page = scenario === "last-page" ? 5 : 2;
			await refresh({ page });
			assert.equal(requests.at(-1).searchParams.get("page"), String(page));
			if (scenario === "page-error") {
				assert.equal(catalog.state.errorKey, "clients.errors.load");
				assert.deepEqual(catalog.state.users, []);
			} else assert.equal(catalog.state.users.length, page === 5 ? 1 : 16);
			break;
		}
		case "sorting":
			await refresh({ sortBy: "balance", sortDirection: "desc" });
			assert.equal(requests.at(-1).searchParams.get("sortDirection"), "desc");
			assert.equal(catalog.state.users[0].id, "user-64");
			break;
		case "search":
			await refresh({ search: "  Remote  " });
			assert.equal(requests.at(-1).searchParams.get("search"), "Remote");
			assert.deepEqual(catalog.state.users.map(user => user.userName), ["Remote Alice"]);
			break;
		case "page-size":
			await refresh({ pageSize: 25 });
			assert.equal(catalog.state.users.length, 25);
			assert.equal(catalog.state.pages, 3);
			break;
		default: assert.fail(`Unknown scenario: ${scenario}`);
	}
}
catalog.dispose();
console.log(`PASS clients_list_${scenario}`);

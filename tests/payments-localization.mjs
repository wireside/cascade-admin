import assert from "node:assert/strict";
import path from "node:path";
import { rolldown } from "rolldown";
import { compileScript, parse } from "@vue/compiler-sfc";
import { transformVueSFC } from "@vue-macros/reactivity-transform/api";
import { createRenderer, h, nextTick, onBeforeUnmount, onMounted, watch } from "vue";

const tableId = "@/components/_s/tables/SDataTable.vue";
const bundle = await rolldown({
	input: "payments-test",
	platform: "node",
	external: ["vue", "vue-i18n"],
	resolve: { alias: { "@": path.resolve("src") } },
	plugins: [{
		name: "payments-test",
		resolveId: id => ["payments-test", tableId].includes(id) ? id : undefined,
		load(id) {
			if (id === "payments-test") return `
				export { deviceOperationsI18n as i18n } from "@/plugins/deviceOperationsI18n";
				export { default as Payments } from "@/pages/payments.vue";
				export { default as SSearchBar } from "@/components/_s/inputs/SSearchBar.vue";
			`;
			if (id === tableId) return `
				import { h } from "vue";
				export default {
					props: ["columns", "rows", "modelValue"],
					setup(props, { slots, emit }) {
						return () => h("table", {}, [
							slots.toolbar({ page: 1, totalPages: 2, setPage: () => {} }),
							...props.columns.map(column => h("th", {}, column.label)),
							...props.rows.slice(0, 4).map(row => h("tr", {
								onClick: () => emit("update:modelValue", [row]),
							}, props.columns.map(({ key }) => h("td", {}, slots["cell-" + key]?.({ value: row[key] }) ?? String(row[key]))))),
						]);
					},
				};
			`;
		},
		transform(code, id) {
			if (!id.endsWith(".vue") || id === tableId) return;
			const source = transformVueSFC(code, id)?.code ?? code;
			return compileScript(parse(source, { filename: id }).descriptor, { id, inlineTemplate: true }).content;
		},
	}],
});
const { output } = await bundle.generate({ format: "esm", paths: id => import.meta.resolve(id) });
await bundle.close();
const { Payments, SSearchBar, i18n } = await import(`data:text/javascript;base64,${Buffer.from(output[0].code).toString("base64")}`);
Object.assign(globalThis, { onBeforeUnmount, onMounted, watch, nextTick });

const node = (type, text = "") => ({ type, text, props: {}, children: [], parent: null, addEventListener() {} });
const detach = item => {
	if (item.parent) item.parent.children.splice(item.parent.children.indexOf(item), 1);
	item.parent = null;
};
const renderer = createRenderer({
	createElement: node, createText: text => node("text", text), createComment: () => node("comment"),
	setText: (item, text) => { item.text = text; },
	setElementText: (item, text) => { item.text = text; item.children = []; },
	patchProp: (item, key, _, value) => { item.props[key] = value; },
	parentNode: item => item.parent,
	nextSibling: item => item.parent?.children[item.parent.children.indexOf(item) + 1] ?? null,
	insert(item, parent, anchor) {
		detach(item);
		item.parent = parent;
		parent.children.splice(anchor ? parent.children.indexOf(anchor) : parent.children.length, 0, item);
	},
	remove: detach,
});
const root = node("root");
const app = renderer.createApp(Payments);
app.use(i18n);
app.component("SSearchBar", SSearchBar);
for (const name of ["VBtn", "VIcon", "VInput", "VSheet", "VSlideXReverseTransition", "SBadge", "SStatus"]) {
	app.component(name, { inheritAttrs: false, setup: (_, { attrs, slots }) => () => h(name, attrs, slots.default?.()) });
}
const visit = (item, predicate) => [...(predicate(item) ? [item] : []), ...item.children.flatMap(child => visit(child, predicate))];
const find = (key, value) => visit(root, item => item.props[key] === value)[0];
const text = () => visit(root, () => true).map(item => item.text).join(" ");
i18n.global.locale.value = "en";
app.mount(root);
try {
	assert.ok(find("placeholder", "Search payments"), "Search must follow the selected language");
	assert.ok(find("aria-label", "Next page"));
	assert.ok(find("aria-label", "Reset payment filters"));
	assert.match(text(), /Payment method/);
	assert.match(text(), /08\/24\/2026,? 11:37/);
	assert.ok(find("label", "Received"));
	assert.match(text(), /Card/);
	assert.match(text(), /Cash/);
	visit(root, item => item.type === "tr")[0].props.onClick();
	await nextTick();
	assert.match(text(), /Payment #34341231/);
	assert.match(text(), /August 24, 2026.*18:38/);
	assert.match(text(), /Chicken and mushroom roti/);
	assert.match(text(), /Receipt items/);
	assert.match(text(), /Quantity: 1/);
	assert.match(text(), /₽\s*450/);
	assert.match(text(), /Cancel payment/);
	find("color", "red").props.onClick();
	await nextTick();
	assert.ok(find("label", "Cancelled"));
	assert.match(text(), /Payment cancelled/);
	assert.equal(find("color", "red").props.disabled, true);

	i18n.global.locale.value = "ru";
	await nextTick();
	assert.ok(find("placeholder", "Поиск платежей"));
	assert.ok(find("aria-label", "Следующая страница"));
	assert.ok(find("label", "Отменён"));
	assert.match(text(), /Платеж №\s*34341231/);
	assert.match(text(), /24 августа 2026 г\..*18:38/);
	assert.match(text(), /Платеж отменён/);
	assert.match(text(), /450\s*₽/);
	assert.equal(find("color", "red").props.disabled, true);
} finally {
	app.unmount();
}
console.log("PASS payments_localization");

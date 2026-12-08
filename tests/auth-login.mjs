import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { rolldown } from "rolldown";
import { parse, compileScript } from "@vue/compiler-sfc";
import { transformVueSFC } from "@vue-macros/reactivity-transform/api";
import { createRenderer, h, nextTick } from "vue";

const scenario = process.argv[2];
assert.ok(["email", "phone", "invalid-form"].includes(scenario));
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const bundle = await rolldown({
	input: path.join(root, "src/components/forms/AuthForm.vue"),
	platform: "node",
	external: ["vue", "vue-i18n"],
	resolve: { alias: { "@": path.join(root, "src") } },
	plugins: [{
		name: "login-form-test",
		resolveId(id) { if (id === "vuetify/labs/rules") return "test-rules"; },
		load(id) {
			if (id === "test-rules") return "export const useRules = () => ({ required: () => value => !!value || 'Required', phone: () => () => true });";
		},
		transform(code, id) {
			if (!id.endsWith(".vue")) return;
			const source = transformVueSFC(code, id)?.code ?? code;
			const result = compileScript(parse(source, { filename: id }).descriptor, { id: "login-form-test", inlineTemplate: true });
			return 'export { deviceOperationsI18n as i18n } from "@/plugins/deviceOperationsI18n";\n'
				+ "const useAuthStore = () => globalThis.loginFormTestStore;\n" + result.content;
		},
	}],
});
const { output } = await bundle.generate({ format: "esm", paths: id => import.meta.resolve(id) });
await bundle.close();
const { default: AuthForm, i18n } = await import(`data:text/javascript;base64,${Buffer.from(output[0].code).toString("base64")}`);
const phoneBundle = await rolldown({
	input: path.join(root, "src/components/inputs/PhoneField.vue"),
	external: ["vue"],
	plugins: [{
		name: "login-phone-field",
		transform(code, id) {
			if (id.endsWith(".vue")) return compileScript(parse(code, { filename: id }).descriptor,
				{ id: "login-phone-field", inlineTemplate: true }).content;
		},
	}],
});
const phone = await phoneBundle.generate({ format: "esm", paths: id => import.meta.resolve(id) });
await phoneBundle.close();
const { default: PhoneField } = await import(`data:text/javascript;base64,${Buffer.from(phone.output[0].code).toString("base64")}`);
const calls = [];
globalThis.loginFormTestStore = { login: async payload => { calls.push(payload); return { isAuthenticated: true }; } };
const node = (type, text = "") => ({ type, text, children: [], props: {}, parent: null });
const renderer = createRenderer({
	createElement: node, createText: text => node("text", text), createComment: text => node("comment", text),
	setText: (target, text) => { target.text = text; },
	setElementText: (target, text) => { target.text = text; target.children = []; },
	parentNode: target => target.parent,
	nextSibling: target => target.parent?.children[target.parent.children.indexOf(target) + 1] ?? null,
	patchProp: (target, key, previous, value) => { target.props[key] = value; },
	insert(target, parent, anchor = null) {
		target.parent = parent;
		const index = anchor ? parent.children.indexOf(anchor) : -1;
		parent.children.splice(index < 0 ? parent.children.length : index, 0, target);
	},
	remove(target) { if (target.parent) target.parent.children.splice(target.parent.children.indexOf(target), 1); },
});
const field = type => ({ inheritAttrs: false, setup: (_, { attrs }) => () => h("input", { type, ...attrs }) });
const app = renderer.createApp(AuthForm);
app.use(i18n);
app.component("STextField", field("text"));
app.component("SMaskInput", field("tel"));
app.component("PhoneField", PhoneField);
app.component("PasswordField", field("password"));
for (const [name, tag] of [["VForm", "form"], ["SBtn", "button"]]) {
	app.component(name, { inheritAttrs: false, setup: (_, { attrs, slots }) => () => h(tag, attrs, slots.default?.()) });
}
const container = node("root");
const find = (target, predicate) => predicate(target) ? target : target.children.map(child => find(child, predicate)).find(Boolean);
app.mount(container);
try {
	const identifier = find(container, target => target.type === "input" && target.props.type !== "password");
	assert.equal(identifier.props.type, "text", "The login field must accept both email and phone without a phone mask");
	assert.match(identifier.props.placeholder, /телефон.*email/i);
	assert.equal(identifier.props.autocomplete, "username");
	const password = find(container, target => target.type === "input" && target.props.type === "password");
	const value = scenario === "email" ? "  PLAYER@EXAMPLE.TEST  " : "+7 (900) 123-45-67";
	identifier.props["onUpdate:modelValue"](value);
	password.props["onUpdate:modelValue"]("test-password");
	i18n.global.locale.value = "en";
	await nextTick();
	assert.equal(identifier.props.placeholder, "Enter phone or email");
	const form = find(container, target => target.type === "form");
	await form.props.onSubmit(Object.assign(Promise.resolve({ valid: scenario !== "invalid-form" }), { preventDefault() {} }));
	assert.deepEqual(calls, scenario === "invalid-form" ? [] : [{ phone: value.trim(), password: "test-password" }]);
} finally {
	app.unmount();
	delete globalThis.loginFormTestStore;
}
console.log(`PASS auth_login_${scenario}`);

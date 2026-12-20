import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { loadConfigFromFile } from "vite";
import { compileStringAsync } from "sass";

export async function checkVuetifyStylesRestart() {
	const root = process.cwd();
	const load = async () => {
		const result = await loadConfigFromFile({ command: "serve", mode: "development" }, path.join(root, "vite.config-v2.ts"));
		const plugin = result.config.plugins.flat(Infinity).find(item => item?.name === "vuetify:styles");
		assert.ok(plugin);
		plugin.configResolved({ root });
		return { config: result.config, plugin };
	};
	for (const { config, plugin } of [await load(), await load()]) {
		for (const component of ["VOverlay", "VMain", "VNavigationDrawer", "VAlert"]) {
			const base = path.join(root, "node_modules/vuetify/lib/components", component, component);
			const importer = base + ".js";
			const resolver = { resolve: async () => ({ id: base + ".css" }) };
			const id = await plugin.resolveId.call(resolver, `./${component}.css`, importer, { custom: {} });
			assert.ok(id, component);
			let source;
			if (id.startsWith("virtual:")) {
				source = plugin.load(id);
				assert.equal(typeof source, "string", `${component}: styles must load after resolving the import in the new plugin instance`);
			} else {
				source = await fs.readFile(id, "utf8");
			}
			const additionalData = config.css?.preprocessorOptions?.sass?.additionalData;
			if (typeof additionalData === "string") source = additionalData + source;
			const css = await compileStringAsync(source, {
				syntax: "indented", url: pathToFileURL(id.startsWith("virtual:") ? base + ".entry.sass" : id),
				loadPaths: [path.join(root, "node_modules")], logger: { warn() {}, debug() {} },
			});
			assert.ok(css.css.includes(`.v-${component.slice(1).replace(/[A-Z]/g, (letter, index) => (index ? "-" : "") + letter.toLowerCase())}`), component);
			assert.ok(css.loadedUrls.some(url => url.pathname.endsWith("/src/assets/styles/_vuetify.scss")), "Custom Vuetify settings must be applied");
		}
	}
}

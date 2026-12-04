import { defineConfig, mergeConfig } from "vite";
import sharedConfig from "./vite.config";

export default defineConfig(mergeConfig({
	...sharedConfig,
	plugins: sharedConfig.plugins?.filter((plugin) => plugin && "name" in plugin ? plugin.name !== "hey-api-plugin" : true),
}, {
	server: {
		open: false,
		watch: {
			ignored: ["**/.vs/**"],
		},
	},
}));

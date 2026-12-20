import { defineConfig } from "@hey-api/openapi-ts";

export default defineConfig({
	input: "src/openapi/central.json",
	output: "src/client",
	plugins: [
		{ name: "@hey-api/client-fetch", throwOnError: true },
		"@pinia/colada",
	],
});

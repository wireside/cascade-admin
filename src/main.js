/**
 * main.js
 *
 * Bootstraps Vuetify and other plugins then mounts the App`
 */

// Plugins
import { registerPlugins } from "@/plugins";

// Components
import App from "./App.vue";

// Composables
import { createApp } from "vue";
import { $formatter } from "@/helpers/formatter";
import { $utils } from "@/helpers/utils";
import { client } from "@/client/client.gen";
import { registerCentralAuth } from "@/api/centralAuth";

const centralApiBaseUrl = import.meta.env.VITE_CENTRAL_API_BASE_URL?.trim();
if (centralApiBaseUrl) {
	client.setConfig({ baseUrl: centralApiBaseUrl.replace(/\/+$/, "") });
}
registerCentralAuth();

const app = createApp(App);

app.config.globalProperties.$formatter = $formatter;
app.config.globalProperties.$utils = $utils;

registerPlugins(app);

app.mount("#app");

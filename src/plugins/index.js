/**
 * plugins/index.js
 *
 * Automatically included in `./src/main.js`
 */

// Plugins
import vuetify from "./vuetify";
import pinia from "./pinia";
import { PiniaColada } from "@pinia/colada";
import router from "@/router";
import { createRulesPlugin } from "vuetify/labs/rules";
import { deviceOperationsI18n } from "./deviceOperationsI18n";
import { languagePlugin } from "./language";

export function registerPlugins(app) {
	app
		.use(vuetify)
		.use(
			createRulesPlugin(
				{
					aliases: {
						phone: (err) => {
							return (v) => /^\d{10}$/.test(v) || err || "Введите правильный номер телефона";
						},
					},
				},
				vuetify.locale
			)
		)
		.use(pinia)
		.use(PiniaColada)
		.use(deviceOperationsI18n)
		.use(languagePlugin, vuetify.locale, deviceOperationsI18n)
		.use(router);
}

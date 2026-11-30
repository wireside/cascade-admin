import "vuetify/styles";
import "../assets/styles/index.scss";
import { en, ru } from "vuetify/locale";
import { cascadeIcons, iconAliases } from "./icons";
import { mdi } from "vuetify/iconsets/mdi";
import "@mdi/font/css/materialdesignicons.css";
import * as labs from "vuetify/labs/components";

import { createVuetify } from "vuetify";

export default createVuetify({
	components: {
		...labs,
	},
	defaults: {
		VBtn: {
			variant: "flat",
			color: "button",
			height: 44,
			rounded: "md",
		},
		VCheckbox: {
			color: "primary",
			density: "compact",
			hideDetails: true,
			falseIcon: "stop",
			trueIcon: "check",
		},
		VTextField: {
			variant: "outlined",
			density: "comfortable",
			hideDetails: "auto",
			bgColor: "rgba(9, 9, 9, 0.5)",
			baseColor: "rgba(255, 255, 255, 0.08)",
		},
		VMaskInput: {
			variant: "outlined",
			density: "comfortable",
			hideDetails: "auto",
			bgColor: "rgba(9, 9, 9, 0.5)",
			baseColor: "rgba(255, 255, 255, 0.08)",
		},
		VDateInput: {
			variant: "outlined",
			density: "comfortable",
			hideDetails: "auto",
			bgColor: "rgba(9, 9, 9, 0.5)",
			baseColor: "rgba(255, 255, 255, 0.08)",
		},
	},
	theme: {
		defaultTheme: "themeDark",
		themes: {
			themeDark: {
				dark: true,
				colors: {
					white: "#FFFFFF",
					background: "#090909",
					"layout-page": "#0E0E0E",
					surface: "#111111",
					sidebar: "#0E0E0E",
					button: "#151515",
					panel: "#191919",
					"device-group-surface": "#111111",
					"device-name-field": "#232323",
					caption: "#939393",
					"device-button": "#262626",
					"device-info": "#60A5FA",
					"device-ink": "#121607",
					"group-01": "#4A9EFF",
					"group-02": "#38BDF8",
					"group-03": "#2DD4BF",
					"group-04": "#34D399",
					"group-05": "#ABF43E",
					"group-06": "#FACC15",
					"group-07": "#F5A623",
					"group-08": "#F87171",
					"group-09": "#FF6B8A",
					"group-10": "#D16CE0",
					"group-11": "#8B7CFF",
					"group-12": "#A3A3A3",
					row: "#141414",
					"row-hover": "#1E1E1E",
					"filter-label": "#868686",
					menu: "#212121",
					filter: "#1B1B1B",
					muted: "#686868",
					"on-primary": "#141414",
					"on-button": "#FFFFFF",
					success: "#34D399",
					warning: "#DFBE00",
					info: "#7FB0FF",
					primary: "rgb(171, 244, 62)",
					secondary: "#8A8A8A",
					error: "#F87171",
					red: "#F87171",
					purple: "#B640B9",
					"deep-purple": "#8D5CFC",
					blue: "#3B82F6",
					orange: "#F37D1D",
					green: "#34D399",
					wall: "#4F4F4F",
					control: "rgb(9, 9, 9)",
					"content-primary": "#F6F6F6",
					"content-secondary": "#B3B3B3",
				},
				variables: {
					"border-color": "#FFFFFF",
					"border-opacity": "0.08",
					"theme-gradient-direction": "90deg",
					"theme-primary-gradient": "#4E8AEE",
					"hover-opacity": 0.08,
				},
			},
		},
	},
	display: {
		mobileBreakpoint: "md",
		thresholds: {
			xs: 0,
			sm: 576,
			md: 1020,
			lg: 1490,
			xl: 1920,
			xxl: 2456,
		},
	},
	locale: {
		locale: "ru",
		fallback: "en",
		messages: { ru, en },
	},
	icons: {
		defaultSet: "cascade",
		aliases: iconAliases,
		sets: {
			cascade: cascadeIcons,
			mdi,
		},
	},
});

import { readonly, ref, watch } from "vue";

const storageKey = "app-language";
const defaultLanguage = "en";
export const supportedLanguages = [
	{ value: "en", title: "English" },
	{ value: "ru", title: "Русский" },
];

function isSupported(value) {
	return supportedLanguages.some(language => language.value === value);
}

function readLanguage() {
	try {
		const saved = globalThis.localStorage?.getItem(storageKey);
		if (isSupported(saved)) return saved;
	} catch {
		// Use browser preferences when the saved choice cannot be read.
	}
	const browserLanguages = globalThis.navigator?.languages;
	const preferred = browserLanguages?.length ? browserLanguages : [globalThis.navigator?.language];
	return preferred.map(value => value?.split("-")[0].toLowerCase()).find(isSupported) ?? defaultLanguage;
}

const language = ref(readLanguage());

export function getLanguage() {
	return language.value;
}

function setLanguage(value) {
	if (!isSupported(value)) return;
	language.value = value;
	try {
		globalThis.localStorage?.setItem(storageKey, value);
	} catch {
		// Keep the current choice when browser storage is unavailable.
	}
}

export function useLanguage() {
	return { language: readonly(language), setLanguage };
}

export const languagePlugin = {
	install(app, locale, i18n) {
		const stop = watch(language, value => {
			locale.current.value = value;
			if (i18n) i18n.global.locale.value = value;
			globalThis.document?.documentElement?.setAttribute("lang", value);
		}, { immediate: true, flush: "sync" });
		app.onUnmount(stop);
	},
};

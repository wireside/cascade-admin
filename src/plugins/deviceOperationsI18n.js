import { createI18n } from "vue-i18n";
import en from "@/locales/device-operations.en.json";
import ru from "@/locales/device-operations.ru.json";
import catalogEn from "@/locales/catalogs.en.json";
import catalogRu from "@/locales/catalogs.ru.json";

const price = { maximumFractionDigits: 2 };
export const deviceOperationsI18n = createI18n({
	legacy: false, locale: "ru", fallbackLocale: "en",
	messages: { en: { ...en, ...catalogEn }, ru: { ...ru, ...catalogRu } },
	numberFormats: { ru: { price }, en: { price } },
});

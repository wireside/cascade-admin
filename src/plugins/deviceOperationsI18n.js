import { createI18n } from "vue-i18n";
import en from "@/locales/device-operations.en.json";
import ru from "@/locales/device-operations.ru.json";
import catalogEn from "@/locales/catalogs.en.json";
import catalogRu from "@/locales/catalogs.ru.json";

const price = { maximumFractionDigits: 2 };
const calendarDay = { day: "numeric", month: "long", year: "numeric" };
const russianPlural = new Intl.PluralRules("ru");
export const deviceOperationsI18n = createI18n({
	legacy: false, locale: "ru", fallbackLocale: "en",
	messages: { en: { ...en, ...catalogEn }, ru: { ...ru, ...catalogRu } },
	datetimeFormats: { ru: { calendarDay }, en: { calendarDay } },
	numberFormats: { ru: { price }, en: { price } },
	pluralRules: { ru: (count, choices, fallback) => choices === 3
		? ["one", "few", "many"].indexOf(russianPlural.select(count))
		: fallback(count, choices) },
});

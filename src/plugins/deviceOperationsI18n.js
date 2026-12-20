import { createI18n } from "vue-i18n";
import en from "@/locales/device-operations.en.json";
import ru from "@/locales/device-operations.ru.json";
import catalogEn from "@/locales/catalogs.en.json";
import catalogRu from "@/locales/catalogs.ru.json";

const price = { maximumFractionDigits: 2 };
const rubles = { style: "currency", currency: "RUB", currencyDisplay: "narrowSymbol", minimumFractionDigits: 0, maximumFractionDigits: 2 };
const calendarDay = { day: "numeric", month: "long", year: "numeric" };
const paymentTime = { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "UTC" };
const paymentDateTime = { ...calendarDay, ...paymentTime };
const paymentListDateTime = { year: "numeric", month: "2-digit", day: "2-digit", ...paymentTime };
const russianPlural = new Intl.PluralRules("ru");
export const deviceOperationsI18n = createI18n({
	legacy: false, locale: "ru", fallbackLocale: "en",
	messages: { en: { ...en, ...catalogEn }, ru: { ...ru, ...catalogRu } },
	datetimeFormats: { ru: { calendarDay, paymentDateTime, paymentListDateTime }, en: { calendarDay, paymentDateTime, paymentListDateTime } },
	numberFormats: { ru: { price, rubles }, en: { price, rubles } },
	pluralRules: { ru: (count, choices, fallback) => choices === 3
		? ["one", "few", "many"].indexOf(russianPlural.select(count))
		: fallback(count, choices) },
});

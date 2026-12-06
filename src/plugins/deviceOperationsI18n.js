import { createI18n } from "vue-i18n";
import en from "@/locales/device-operations.en.json";
import ru from "@/locales/device-operations.ru.json";

export const deviceOperationsI18n = createI18n({ legacy: false, locale: "ru", fallbackLocale: "en", messages: { en, ru } });

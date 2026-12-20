import { deviceOperationsI18n as i18n } from "@/plugins/deviceOperationsI18n";

export function translateServiceMessage(message, fallbackKey = "", parameters = {}) {
	if (typeof message === "string" && (i18n.global.te(message) || i18n.global.te(message, "en"))) {
		return i18n.global.t(message, parameters);
	}
	if (fallbackKey) return i18n.global.t(fallbackKey, parameters);
	if (typeof message !== "string") return "";
	return /^[A-Z][A-Za-z0-9]*(\.[A-Z][A-Za-z0-9]*)+$/.test(message)
		? i18n.global.t("common.errors.request") : message;
}

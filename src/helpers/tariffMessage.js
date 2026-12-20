import { computed, shallowRef } from "vue";
import { deviceOperationsI18n as i18n } from "@/plugins/deviceOperationsI18n";
import { translateServiceMessage } from "./serviceMessage";

export function tariffError(error) {
	if (error instanceof TypeError) return "rates.errors.network";
	if (error?.messages?.length) return error.messages;
	return error?.parameters ? { key: error.message, parameters: error.parameters }
		: error?.message || "rates.errors.request";
}

function translateMessage(message) {
	if (Array.isArray(message)) return message.map(translateMessage).join(" ");
	if (message?.key) {
		const parameters = { ...message.parameters };
		if (message.cause) parameters.error = translateMessage(message.cause);
		return i18n.global.t(message.key, parameters);
	}
	return translateServiceMessage(message);
}

export function tariffMessage(initial = "") {
	const message = shallowRef(initial);
	return computed({ get: () => translateMessage(message.value), set: value => { message.value = value; } });
}

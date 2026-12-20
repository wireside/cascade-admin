import { inject, watch } from "vue";

export function useCentralRecovery(reload, blocked = () => false) {
	const mode = inject("centralMode", null);
	if (!mode) return;
	let pending = false;
	watch([mode, blocked], ([current, busy], [previous]) => {
		if (current !== "primary") {
			pending = false;
			return;
		}
		if (previous === "fallback" || previous === "offline") pending = true;
		if (!pending || busy) return;
		pending = false;
		return reload();
	});
}

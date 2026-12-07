export function formatTariffDuration(value) {
	const match = /^(?:(\d+)\.)?(\d{1,2}):([0-5]\d):[0-5]\d(?:\.\d{1,7})?$/.exec(value || "");
	if (!match) return value || "—";
	const hours = Number(match[1] || 0) * 24 + Number(match[2]);
	return `${String(hours).padStart(2, "0")}:${match[3]}`;
}

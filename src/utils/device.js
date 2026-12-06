const STATUS = {
	online: { label: "Включён", tone: "success" },
	offline: { label: "Выключен", tone: "secondary" },
	maintenance: { label: "Обслуживание", tone: "warning" },
	active: { label: "В игре", tone: "success" },
	paused: { label: "Сеанс на паузе", tone: "warning" },
	completed: { label: "Сеанс завершён", tone: "secondary" },
	error: { label: "Ошибка", tone: "error" },
	unknown: { label: "Нет данных", tone: "secondary" },
};

const STATUS_KEYS = new Map([
	["online", "online"], ["powered-on", "online"], ["включен", "online"], ["включена", "online"],
	["offline", "offline"], ["powered-off", "offline"], ["выключен", "offline"], ["выключена", "offline"], ["не в сети", "offline"],
	["maintenance", "maintenance"], ["service", "maintenance"], ["обслуживание", "maintenance"], ["на обслуживании", "maintenance"],
	["active", "active"], ["in-session", "active"], ["в игре", "active"], ["сеанс активен", "active"],
	["paused", "paused"], ["на паузе", "paused"], ["сеанс на паузе", "paused"],
	["error", "error"], ["ошибка", "error"],
]);

const safeTones = new Set(["success", "warning", "secondary", "error", "info", "muted", "red"]);

export function deviceText(value) {
	if (typeof value === "string") return value.trim();
	if (typeof value === "number" && Number.isFinite(value)) return String(value);
	if (!value || typeof value !== "object") return "";
	return deviceText(value.name ?? value.userName ?? value.title ?? value.label);
}

function statusKey(status) {
	const key = deviceText(status).toLowerCase().replaceAll("ё", "е").replaceAll("_", "-");
	return STATUS_KEYS.get(key);
}

export function deviceClientName(device) {
	return deviceText(device?.client) || deviceText(device?.session?.client) || deviceText(device?.session?.user);
}

export function hasDeviceSession(device) {
	if (device?.sessionCompleted) return false;
	const session = device?.session;
	if (session != null) return session.status === 0 || session.status === 1 || Boolean(session.id);
	return deviceText(device?.client) !== "" || ["active", "paused"].includes(statusKey(device?.status));
}

export function devicePowerState(device) {
	const status = statusKey(device?.status);
	if (device?.online === false || status === "offline") return "off";
	if (device?.online === true || ["online", "active", "paused"].includes(status)) return "on";
	return "unknown";
}

export function deviceStatus(device) {
	const raw = device?.status;
	const key = statusKey(raw);
	if (["offline", "maintenance", "error"].includes(key)) return STATUS[key];
	const power = devicePowerState(device);
	if (power === "off") return STATUS.offline;

	if (device?.sessionCompleted) return STATUS.completed;
	const sessionStatus = device?.session?.status;
	if (sessionStatus === 0) return STATUS.paused;
	if (sessionStatus === 1) return STATUS.active;
	if (key) return STATUS[key];
	if (raw?.tone === "orange") return { ...STATUS.maintenance, label: deviceText(raw) || STATUS.maintenance.label };
	const label = typeof raw === "number" ? "" : deviceText(raw);
	if (label && label !== "—") {
		return { label, tone: safeTones.has(raw?.tone) ? raw.tone : "secondary" };
	}
	return power === "on" ? STATUS.online : STATUS.unknown;
}

export function deviceStatusTone(device) {
	return deviceStatus(device).tone;
}

const clockFormat = new Intl.DateTimeFormat("ru-RU", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
const dateFormat = new Intl.DateTimeFormat("ru-RU", { day: "2-digit", month: "2-digit", year: "numeric" });

function toTimestamp(value) {
	if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T/.test(value)) return null;
	const date = new Date(value);
	return Number.isFinite(date.getTime()) ? date : null;
}

export function deviceTime(value) {
	if (typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(value)) return value;
	const date = toTimestamp(value);
	return date ? clockFormat.format(date) : "";
}

export function deviceBooking(device) {
	const booking = device?.booking;
	if (["cancelled", "canceled", "expired", "completed"].includes(booking?.status)) return null;
	const start = booking?.startAt ?? booking?.start ?? device?.nextBookingTime;
	const time = deviceTime(start);
	const label = deviceText(booking);
	const date = toTimestamp(start);
	if (!time && booking !== true && !booking?.id && (!label || label === "Без брони" || label === "—")) return null;
	return {
		label: "Есть бронь",
		date: date ? dateFormat.format(date) : time ? "Сегодня" : "",
		time,
		end: deviceTime(booking?.endAt ?? booking?.end),
		client: deviceText(booking?.client),
	};
}

const numberFormat = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 1 });

export function deviceDisks(disks) {
	if (!Array.isArray(disks)) return [];
	return disks.filter((disk) => disk && typeof disk === "object").map((disk) => {
		const { capacityGb, freeGb } = disk;
		const hasCapacity = Number.isFinite(capacityGb) && capacityGb > 0;
		const hasFree = hasCapacity && Number.isFinite(freeGb) && freeGb >= 0 && freeGb <= capacityGb;
		const percent = Number.isFinite(disk.usedPercent) ? disk.usedPercent : hasFree ? (1 - freeGb / capacityGb) * 100 : null;
		const usedPercent = percent === null ? null : Math.round(Math.max(0, Math.min(100, percent)));
		return {
			name: deviceText(disk.name) || "Диск",
			caption: deviceText(disk.caption) || (hasFree ? `${numberFormat.format(freeGb)} ГБ свободно из ${numberFormat.format(capacityGb)} ГБ` : ""),
			usedPercent,
			tone: usedPercent >= 95 ? "red" : "primary",
		};
	});
}

export function matchesDeviceFilter(device, filter) {
	switch (filter) {
		case "powered":
			return devicePowerState(device) === "on";
		case "session":
			return hasDeviceSession(device);
		case "service":
			return statusKey(device?.status) === "maintenance" || device?.status?.tone === "orange";
		case "admin":
			return device?.highAccess === true;
		case "shell":
			return device?.shellRunning === false;
		default:
			return true;
	}
}

const pluralRules = new Intl.PluralRules("ru");

export function formatDeviceCount(count) {
	const forms = { one: "устройство", few: "устройства", many: "устройств" };
	return `${count} ${forms[pluralRules.select(count)]}`;
}

export function formatSessionCount(count, active = false) {
	const forms = active
		? { one: "активный сеанс", few: "активных сеанса", many: "активных сеансов" }
		: { one: "сеанс", few: "сеанса", many: "сеансов" };
	return `${count} ${forms[pluralRules.select(count)]}`;
}

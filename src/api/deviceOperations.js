import {
	deleteSessionDelete, getSessionIndex, postDevicePowerExecute, postDevicePowerPreview,
	postSessionPause, postSessionResume, postSessionStart,
} from "@/client/sdk.gen";

async function request(endpoint, options) {
	const { data, response, error } = await endpoint({ ...options, throwOnError: false });
	if (!response?.ok) throw new Error(error?.message || ({
		401: "unauthorized", 403: "forbidden", 404: "notFound", 409: "conflict",
	})[response?.status] || "request");
	return data;
}

export function durationFromMinutes(value) {
	const text = String(value).trim(), minutes = Number(text);
	if (!/^\d+$/.test(text) || !Number.isSafeInteger(minutes) || minutes < 1 || BigInt(minutes) * 600000000n > 9223372036854775807n)
		throw new Error("duration");
	const days = Math.floor(minutes / 1440), hours = String(Math.floor(minutes % 1440 / 60)).padStart(2, "0");
	return `${days ? `${days}.` : ""}${hours}:${String(minutes % 60).padStart(2, "0")}:00`;
}

export function durationToMilliseconds(value) {
	const match = /^(?:(\d+)\.)?(\d{1,2}):([0-5]\d):([0-5]\d)(?:\.(\d{1,7}))?$/.exec(value ?? "");
	if (!match) return NaN;
	const [, days = 0, hours, minutes, seconds, fraction = 0] = match;
	return ((+days * 24 + +hours) * 3600 + +minutes * 60 + +seconds + Number(`0.${fraction}`)) * 1000;
}

export function sessionEndsAt(session) {
	if (!session || session.status !== 1) return NaN;
	const changed = Date.parse(/(?:Z|[+-]\d{2}:\d{2})$/i.test(session.statusChangedAt) ? session.statusChangedAt : `${session.statusChangedAt}Z`);
	return changed + durationToMilliseconds(session.duration);
}

export function isSessionCompleted(session, completedAt) {
	return Math.abs(sessionEndsAt(session) - Date.parse(completedAt)) < 2;
}

const sessionActions = { pause: postSessionPause, resume: postSessionResume, finish: deleteSessionDelete };

export const deviceOperations = {
	async session(deviceId) {
		const data = await request(getSessionIndex, { query: { deviceId, page: 1, pageSize: 2 }, cache: "no-store" });
		const session = data?.items?.[0];
		if (!Array.isArray(data?.items) || data.items.length > 1 || data.pages > 1 || data.total > 1 ||
			session && (!session.id || session.deviceId !== deviceId || ![0, 1].includes(session.status))) throw new Error("request");
		return session ?? null;
	},
	async changeSession(action, deviceId, sessionId, minutes) {
		if (action === "start") return request(postSessionStart, { query: { deviceId, duration: durationFromMinutes(minutes) } });
		return request(sessionActions[action], { query: { id: sessionId } });
	},
	async previewPower(selection) {
		const preview = await request(postDevicePowerPreview, { body: selection });
		const targets = preview?.targets;
		if (preview?.action !== selection.action || !Array.isArray(targets) || targets.length !== selection.deviceIds.length) throw new Error("request");
		const ids = new Set(targets.map(target => target?.deviceId));
		if (!selection.deviceIds.every(id => ids.has(id))) throw new Error("request");
		const confirmedSessions = targets.filter(target => target.requiresSessionConfirmation)
			.map(({ deviceId, sessionId, sessionStatus, sessionChangedAt, sessionDuration }) => ({
				deviceId, sessionId, sessionStatus, sessionChangedAt, sessionDuration,
			}));
		return { targets, confirmedSessions };
	},
	executePower: (selection, confirmedSessions) => request(postDevicePowerExecute, { body: { selection, confirmedSessions } }),
};

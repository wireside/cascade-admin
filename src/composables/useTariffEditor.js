import { computed, reactive } from "vue";
import { tariffError, tariffMessage } from "@/helpers/tariffMessage";
import { tariffApi } from "@/api/tariffs";
import { formatTariffDuration } from "@/helpers/tariffDuration";

const emptyScope = () => ({ clusters: [], locations: [], zones: [], devices: [] });
const scheduleBody = (form) => ({ enabled: form.enabled, weekdays: [...form.weekdays].sort() });
const equal = (left, right) => JSON.stringify(left) === JSON.stringify(right);
function coreBody(form) {
	return {
		organizationId: form.organizationId, clusterId: form.clusterId || null, locationId: form.locationId || null,
		zoneId: form.zoneId || null, deviceId: form.deviceId || null, name: form.name.trim(),
		duration: formatDuration(form.duration), price: Number(String(form.price).trim().replace(",", ".")),
	};
}

function formatDuration(value) {
	const text = String(value ?? "").trim();
	const time = /^(\d+):([0-5]\d)$/.exec(text);
	const minutes = /^\d+$/.test(text) ? Number(text) : time ? Number(time[1]) * 60 + Number(time[2]) : NaN;
	if (!Number.isSafeInteger(minutes)) return text;
	const days = Math.floor(minutes / 1440);
	const hours = String(Math.floor(minutes % 1440 / 60)).padStart(2, "0");
	return `${days ? `${days}.` : ""}${hours}:${String(minutes % 60).padStart(2, "0")}:00`;
}

function positiveDuration(value) {
	const match = /^(?:(\d+)\.)?(\d{1,2}):([0-5]\d):([0-5]\d)(?:\.(\d{1,7}))?$/.exec(value);
	if (!match || Number(match[2]) > 23) return false;
	const ticks = ((BigInt(match[1] || 0) * 24n + BigInt(match[2])) * 3600n
		+ BigInt(match[3]) * 60n + BigInt(match[4])) * 10000000n + BigInt((match[5] || "").padEnd(7, "0"));
	return ticks > 0n && ticks <= 9223372036854775807n;
}

export function createTariffEditorModel(api = tariffApi) {
	const state = reactive({
		open: false, id: "", form: {}, scope: emptyScope(), loadingTariff: false, loadingScope: false, loadingSchedule: false,
		ready: false, saving: false, error: tariffMessage(), scopeError: tariffMessage(), savedCore: null, savedSchedule: null,
		changed: false, deleteTarget: null, deleting: false, deleteError: tariffMessage(), reserve: false,
	});
	let scopeRequest = 0;
	let lifetime = 0;
	let disposed = false;
	const locations = computed(() => state.scope.locations.filter((item) => !state.form.clusterId || item.clusterId === state.form.clusterId));
	const zones = computed(() => state.scope.zones.filter((item) => locations.value.some((location) => location.id === item.locationId)
		&& (!state.form.locationId || item.locationId === state.form.locationId)));
	const devices = computed(() => state.scope.devices.filter((item) => locations.value.some((location) => location.id === item.locationId)
		&& (!state.form.locationId || item.locationId === state.form.locationId) && (!state.form.zoneId || item.zoneId === state.form.zoneId)));
	const dirty = computed(() => state.open && (!state.savedCore || !equal(coreBody(state.form), state.savedCore)
		|| !equal(scheduleBody(state.form), state.savedSchedule)));
	const canSave = computed(() => state.open && state.ready && !state.loadingScope && !state.scopeError && !state.saving && dirty.value);
	const durationInput = computed({
		get: () => state.form.duration ? formatTariffDuration(state.form.duration) : "",
		set: (value) => { state.form.duration = value; },
	});

	async function loadScope() {
		const request = ++scopeRequest;
		state.scope = emptyScope();
		state.scopeError = "";
		state.loadingScope = true;
		try {
			const scope = state.form.organizationId ? await api.getScope(state.form.organizationId) : emptyScope();
			if (!disposed && request === scopeRequest) state.scope = scope;
		} catch (error) {
			if (!disposed && request === scopeRequest) state.scopeError = tariffError(error);
		} finally {
			if (!disposed && request === scopeRequest) state.loadingScope = false;
		}
	}

	async function reloadSchedule() {
		const request = lifetime;
		state.loadingSchedule = true;
		state.error = "";
		try {
			const schedule = state.id ? await api.getSchedule(state.id) : { enabled: false, weekdays: [] };
			if (disposed || request !== lifetime) return;
			state.savedSchedule = scheduleBody(schedule);
			Object.assign(state.form, scheduleBody(schedule));
			state.ready = true;
		} catch (error) {
			if (!disposed && request === lifetime) state.error = tariffError(error);
		} finally {
			if (!disposed && request === lifetime) state.loadingSchedule = false;
		}
	}

	async function open(selectedTariff = null, organizationId = "") {
		if (disposed || state.saving || state.deleting) return;
		const request = ++lifetime;
		state.reserve = false;
		++scopeRequest;
		state.id = selectedTariff?.id || "";
		state.form = { organizationId, clusterId: null, locationId: null, zoneId: null, deviceId: null,
			name: "", price: "", duration: "", enabled: false, weekdays: [] };
		state.savedCore = null;
		state.savedSchedule = null;
		state.scope = emptyScope();
		state.scopeError = "";
		state.loadingScope = false;
		state.loadingSchedule = false;
		state.loadingTariff = Boolean(state.id);
		state.ready = false;
		state.changed = false;
		state.error = "";
		state.open = true;
		try {
			const tariff = state.id ? await api.getTariff(state.id) : null;
			if (disposed || request !== lifetime) return;
			if (tariff) {
				Object.assign(state.form, {
					organizationId: tariff.organizationId, clusterId: tariff.clusterId || null, locationId: tariff.locationId || null,
					zoneId: tariff.zoneId || null, deviceId: tariff.deviceId || null,
					name: tariff.name, price: tariff.price, duration: tariff.duration,
				});
				state.savedCore = coreBody(state.form);
			}
			state.loadingTariff = false;
			await Promise.all([loadScope(), reloadSchedule()]);
		} catch (error) {
			if (!disposed && request === lifetime) state.error = tariffError(error);
		} finally {
			if (!disposed && request === lifetime) state.loadingTariff = false;
		}
	}

	function openCached(tariff, schedule) {
		if (disposed || state.saving || state.deleting || !schedule?.canEdit) return;
		++lifetime;
		++scopeRequest;
		state.form = { ...tariff, ...scheduleBody(schedule) };
		Object.assign(state, {
			id: tariff.id, reserve: true, open: true, ready: true, changed: false, error: "", scopeError: "",
			loadingTariff: false, loadingScope: false, loadingSchedule: false, scope: emptyScope(),
			savedCore: coreBody(state.form), savedSchedule: scheduleBody(state.form),
		});
	}

	function close() {
		if (!state.open || state.saving) return null;
		const result = state.changed ? { id: state.id, organizationId: state.savedCore.organizationId } : null;
		state.open = false;
		++lifetime;
		++scopeRequest;
		return result;
	}

	function changeCluster(id) {
		Object.assign(state.form, { clusterId: id || null, locationId: null, zoneId: null, deviceId: null });
	}
	function changeLocation(id) {
		Object.assign(state.form, { locationId: id || null, zoneId: null, deviceId: null });
	}
	function changeZone(id) {
		Object.assign(state.form, { zoneId: id || null, deviceId: null });
	}
	async function changeOrganization(id) {
		state.form.organizationId = id || "";
		changeCluster(null);
		await loadScope();
	}

	function validate(body) {
		if (!body.organizationId) return "rates.validation.organization";
		if (!body.name || body.name.length > 255) return "rates.validation.name";
		if (!String(state.form.price).trim() || !Number.isFinite(body.price) || body.price < 0) return "rates.validation.price";
		if (!positiveDuration(body.duration)) return "rates.validation.duration";
		if (state.reserve) return "";
		for (const [key, items] of [["clusterId", state.scope.clusters], ["locationId", locations.value], ["zoneId", zones.value], ["deviceId", devices.value]]) {
			if (body[key] && !items.some((item) => item.id === body[key])) return "rates.validation.scope";
		}
		return "";
	}

	function normalizeDuration() {
		state.form.duration = formatDuration(state.form.duration);
	}

	async function save() {
		if (disposed || !state.open || !state.ready || state.saving || state.loadingScope || state.scopeError) return null;
		normalizeDuration();
		const body = coreBody(state.form);
		state.error = validate(body);
		if (state.error) return null;
		const schedule = scheduleBody(state.form);
		state.saving = true;
		let coreSaved = false;
		try {
			if (state.reserve) {
				await api.updateCachedTariff(state.id, { name: body.name, price: body.price, duration: body.duration, ...schedule });
				state.open = false;
				return { id: state.id, organizationId: body.organizationId };
			}
			if (!state.id || !equal(body, state.savedCore)) {
				const tariff = state.id ? await api.updateTariff(state.id, body) : await api.createTariff(body);
				state.id = tariff.id;
				state.savedCore = body;
				state.changed = true;
				coreSaved = true;
			}
			if (!equal(schedule, state.savedSchedule)) {
				await api.saveSchedule(state.id, schedule);
				state.savedSchedule = schedule;
				state.changed = true;
			}
			state.open = false;
			return { id: state.id, organizationId: body.organizationId };
		} catch (error) {
			state.error = coreSaved ? { key: "rates.errors.partialSave", cause: tariffError(error) } : tariffError(error);
			return null;
		} finally {
			state.saving = false;
		}
	}

	function askDelete(tariff) {
		if (state.saving || state.deleting) return null;
		const result = close();
		state.deleteTarget = tariff;
		state.deleteError = "";
		return result;
	}
	function cancelDelete() {
		if (!state.deleting) state.deleteTarget = null;
	}
	async function remove() {
		if (disposed || state.deleting || !state.deleteTarget) return null;
		const tariff = state.deleteTarget;
		state.deleting = true;
		state.deleteError = "";
		try {
			await api.deleteTariff(tariff.id);
			state.deleteTarget = null;
			return tariff;
		} catch (error) {
			state.deleteError = tariffError(error);
			return null;
		} finally {
			state.deleting = false;
		}
	}
	function dispose() {
		disposed = true;
		++lifetime;
		++scopeRequest;
	}
	return { state, dirty, canSave, durationInput, locations, zones, devices, open, openCached, close, loadScope, reloadSchedule,
		changeOrganization, changeCluster, changeLocation, changeZone, normalizeDuration, save, askDelete, cancelDelete, remove, dispose };
}

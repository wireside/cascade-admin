import { computed, reactive } from "vue";
import { softwareApi, softwareActionError, softwareError } from "@/api/software";

const emptyScope = () => ({ clusters: [], locations: [], zones: [], devices: [] });
const emptyForm = () => ({ category: 0, organizationId: "", clusterId: null, locationId: null, zoneId: null, deviceId: null,
	name: "", relativePath: "", launchArguments: "", imageUrl: "", logoUrl: "", steamAppId: "", groupIds: [] });
const optional = value => String(value || "").trim() || null;
const bodyOf = form => ({ category: form.category, organizationId: form.organizationId, clusterId: form.clusterId || null,
	locationId: form.locationId || null, zoneId: form.zoneId || null, deviceId: form.deviceId || null,
	name: form.name.trim(), relativePath: form.relativePath.trim(), launchArguments: optional(form.launchArguments),
	imageUrl: optional(form.imageUrl), logoUrl: optional(form.logoUrl), steamAppId: optional(form.steamAppId) });
const validUrl = value => { try { return ["http:", "https:"].includes(new URL(value).protocol); } catch { return false; } };

export function createSoftwareEditorModel(api = softwareApi, defaultCategory = 0) {
	const state = reactive({ id: "", form: emptyForm(), organizations: [], scope: emptyScope(), ready: false,
		loading: false, loadingScope: false, saving: false, error: "", scopeError: "", steamValue: "", steamError: "", lookingUp: false });
	let disposed = false, request = 0, scopeRequest = 0, fixedScope = false;
	const locations = computed(() => state.scope.locations.filter(item => !state.form.clusterId || item.clusterId === state.form.clusterId));
	const zones = computed(() => state.scope.zones.filter(item => locations.value.some(location => location.id === item.locationId)
		&& (!state.form.locationId || item.locationId === state.form.locationId)));
	const devices = computed(() => state.scope.devices.filter(item => locations.value.some(location => location.id === item.locationId)
		&& (!state.form.locationId || item.locationId === state.form.locationId) && (!state.form.zoneId || item.zoneId === state.form.zoneId)));
	const canSave = computed(() => state.ready && !state.loading && !state.loadingScope && !state.scopeError && !state.saving && !state.lookingUp);

	async function loadScope() {
		const current = ++scopeRequest;
		Object.assign(state, { scope: emptyScope(), scopeError: "", loadingScope: true });
		try {
			const scope = state.form.organizationId ? await api.getScope(state.form.organizationId) : emptyScope();
			if (!disposed && current === scopeRequest) state.scope = scope;
		} catch (error) { if (!disposed && current === scopeRequest) state.scopeError = softwareError(error); }
		finally { if (!disposed && current === scopeRequest) state.loadingScope = false; }
	}
	async function open(id, options = {}) {
		const current = ++request;
		++scopeRequest;
		fixedScope = options.fixedScope === true;
		Object.assign(state, { id: id === "new" ? "" : id, form: { ...emptyForm(), category: defaultCategory }, organizations: [], scope: emptyScope(), ready: false,
			loading: true, loadingScope: false, saving: false, lookingUp: false, error: "", scopeError: "", steamValue: "", steamError: "" });
		try {
			const [organizations, item] = await Promise.all([api.getOrganizations(), state.id ? api.getSoftware(state.id) : null]);
			if (disposed || current !== request) return;
			state.organizations = organizations;
			if (item) for (const key of Object.keys(emptyForm())) state.form[key] = item[key] ?? emptyForm()[key];
			else state.form.organizationId = organizations.find(org => org.id === options.organizationId)?.id
				?? (organizations.length === 1 ? organizations[0].id : "");
			state.steamValue = state.form.steamAppId;
			if (!fixedScope) await loadScope();
			if (!disposed && current === request) state.ready = true;
		} catch (error) { if (!disposed && current === request) state.error = softwareError(error); }
		finally { if (!disposed && current === request) state.loading = false; }
	}
	function changeCluster(id) { Object.assign(state.form, { clusterId: id || null, locationId: null, zoneId: null, deviceId: null }); }
	function changeLocation(id) { Object.assign(state.form, { locationId: id || null, zoneId: null, deviceId: null }); }
	function changeZone(id) { Object.assign(state.form, { zoneId: id || null, deviceId: null }); }
	async function changeOrganization(id) {
		state.form.organizationId = id || "";
		if (state.error === "software.validation.organization" && state.organizations.some(org => org.id === id)) state.error = "";
		changeCluster(null);
		if (!fixedScope) await loadScope();
	}
	function validate(body) {
		if (!Number.isInteger(body.category) || body.category < 0 || body.category > 3) return "software.validation.category";
		if (!body.name || !body.relativePath) return "software.validation.required";
		if (!state.organizations.some(item => item.id === body.organizationId)) return "software.validation.organization";
		if (!fixedScope) {
			for (const [key, items] of [["clusterId", state.scope.clusters], ["locationId", locations.value], ["zoneId", zones.value], ["deviceId", devices.value]]) {
				if (body[key] && !items.some(item => item.id === body[key])) return "software.validation.scope";
			}
		}
		if ([body.imageUrl, body.logoUrl].some(value => value && !validUrl(value))) return "software.validation.url";
		if (body.steamAppId && !/^\d+$/.test(body.steamAppId)) return "software.validation.steam";
		return "";
	}
	async function save(groupIds, groupCategory) {
		if (disposed || !canSave.value) return null;
		const body = bodyOf(state.form);
		if (Array.isArray(groupIds)) {
			body.groupIds = groupIds;
			if (groupCategory) body.groupCategory = groupCategory;
		}
		state.error = validate(body);
		if (state.error) return null;
		state.saving = true;
		const current = request;
		try {
			const item = await (state.id ? api.update(state.id, body) : api.create(body));
			if (disposed || current !== request) return null;
			state.id = item.id;
			return item;
		} catch (error) { if (!disposed && current === request) state.error = softwareActionError(error); return null; }
		finally { if (!disposed && current === request) state.saving = false; }
	}
	async function lookupSteam() {
		if (disposed || !state.ready || state.lookingUp || state.saving) return;
		state.steamError = "";
		if (!state.steamValue.trim()) { state.steamError = "software.validation.steamLookup"; return; }
		state.lookingUp = true;
		const current = request;
		try {
			const result = await api.lookupSteam(state.steamValue.trim());
			if (disposed || current !== request) return;
			importSteam(result);
		} catch (error) { if (!disposed && current === request) state.steamError = softwareActionError(error); }
		finally { if (!disposed && current === request) state.lookingUp = false; }
	}
	function importSteam(result) {
		Object.assign(state.form, { name: result.name, steamAppId: result.steamAppId, imageUrl: result.imageUrl || "", logoUrl: result.logoUrl || "" });
	}
	function dispose() { disposed = true; ++request; ++scopeRequest; }
	return { state, canSave, locations, zones, devices, open, loadScope, changeOrganization, changeCluster, changeLocation, changeZone, save, lookupSteam, importSteam, dispose };
}

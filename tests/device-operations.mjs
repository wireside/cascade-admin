import assert from "node:assert/strict";
import path from "node:path";
import { rolldown } from "rolldown";

const bundle = await rolldown({
	input: "operations-test",
	resolve: { alias: { "@": path.resolve("src") } },
	plugins: [{
		name: "operations-test",
		resolveId: id => id === "operations-test" ? id : undefined,
		load: id => id === "operations-test"
			? 'export { deviceOperations, isSessionCompleted } from "@/api/deviceOperations"; export { client } from "@/client/client.gen";'
			: undefined,
	}],
});
const { output } = await bundle.generate({ format: "esm" });
await bundle.close();
const { client, deviceOperations: api, isSessionCompleted } = await import(
	`data:text/javascript;base64,${Buffer.from(output[0].code).toString("base64")}`
);
const duration = "01:00:00", statusChangedAt = "2026-12-06T09:00:00Z";
let session = null;
let conflict = false;
const calls = [];
client.setConfig({ baseUrl: "http://central.test", fetch: async request => {
	const url = new URL(request.url);
	const body = request.body ? await request.json() : null;
	calls.push({ endpoint: url.pathname, method: request.method, query: Object.fromEntries(url.searchParams), body });
	if (url.pathname === "/Session/Index") return Response.json({ items: session ? [session] : [], pages: 1, total: Number(Boolean(session)) });
	if (url.pathname === "/Session/Start") session = { id: "s", deviceId: "pc", status: 1, duration, statusChangedAt };
	if (url.pathname === "/Session/Pause") session.status = 0;
	if (url.pathname === "/Session/Resume") session.status = 1;
	if (url.pathname === "/Session/Delete") session = null;
	if (url.pathname === "/DevicePower/Preview") return Response.json({
		action: body.action,
		targets: body.deviceIds.map(deviceId => ({ deviceId, requiresSessionConfirmation: deviceId === "pc" && body.action === "restart",
			sessionId: "s", sessionStatus: 1, sessionChangedAt: statusChangedAt, sessionDuration: duration })),
	});
	if (url.pathname === "/DevicePower/Execute") {
		if (conflict) return Response.json({ message: "DevicePower.SessionConfirmationRequired" }, { status: 409 });
		return Response.json(body.selection.deviceIds.map(deviceId => ({ deviceId, message: "DevicePower.WindowsAccepted" })));
	}
	return session ? Response.json(session) : new Response(null, { status: 204 });
} });
assert.equal(await api.session("pc"), null);
await api.changeSession("start", "pc", null, "60");
assert.deepEqual(calls.at(-1).query, { deviceId: "pc", duration });
assert.equal((await api.session("pc")).status, 1);
await api.changeSession("pause", "pc", "s");
assert.deepEqual(calls.at(-1).query, { id: "s" });
assert.equal((await api.session("pc")).status, 0);
await api.changeSession("resume", "pc", "s");
assert.equal((await api.session("pc")).status, 1);
assert.equal(isSessionCompleted(session, null), false);
assert.equal(isSessionCompleted(session, "2026-12-06T10:00:02Z"), false);
assert.equal(isSessionCompleted(session, "2026-12-06T10:00:00Z"), true);
await api.changeSession("finish", "pc", "s");
assert.equal(calls.at(-1).method, "DELETE");
assert.equal(await api.session("pc"), null);
await assert.rejects(api.changeSession("start", "pc", null, "0"));
assert.equal(calls.at(-1).endpoint, "/Session/Index");
const selection = { locationId: "club", zoneId: "zone", deviceIds: ["pc", "spare"], action: "restart" };
const preview = await api.previewPower(selection);
assert.deepEqual(preview.confirmedSessions, [{ deviceId: "pc", sessionId: "s", sessionStatus: 1, sessionChangedAt: statusChangedAt, sessionDuration: duration }]);
assert.equal((await api.executePower(selection, preview.confirmedSessions)).length, 2);
assert.deepEqual(calls.at(-1).body, { selection, confirmedSessions: preview.confirmedSessions });
conflict = true;
await assert.rejects(api.executePower(selection, preview.confirmedSessions), /SessionConfirmationRequired/);
conflict = false;
for (const action of ["wake", "shutdown", "logOff", "refreshMac"]) {
	const request = { locationId: "club", deviceIds: ["pc"], action };
	assert.deepEqual((await api.previewPower(request)).confirmedSessions, []);
	await api.executePower(request, []);
	assert.equal(calls.at(-1).body.selection.action, action);
}
console.log("PASS Central session and power operations");

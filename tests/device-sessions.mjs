import assert from "node:assert/strict";
import { rolldown } from "rolldown";
import path from "node:path";

const [scenario, minutes, expected] = process.argv.slice(2);
assert.equal(scenario, "start-timespan");
const bundle = await rolldown({
	input: "session-test",
	resolve: { alias: { "@": path.resolve("src") } },
	plugins: [{
		name: "session-test",
		resolveId: id => id === "session-test" ? id : undefined,
		load: id => id === "session-test" ? `
			export { client } from "@/client/client.gen";
			export { deviceOperations } from "@/api/deviceOperations";
		` : undefined,
	}],
});
const { output } = await bundle.generate({ format: "esm" });
await bundle.close();
const { client, deviceOperations } = await import(`data:text/javascript;base64,${Buffer.from(output[0].code).toString("base64")}`);
const calls = [];
client.setConfig({ baseUrl: "http://central.test", fetch: async request => {
	calls.push(request);
	return Response.json({ id: "session", deviceId: "pc" });
} });
assert.equal((await deviceOperations.changeSession("start", "pc", null, minutes)).id, "session");
assert.equal(calls.length, 1);
const [request] = calls;
assert.equal(request.method, "POST");
const url = new URL(request.url);
assert.equal(url.pathname, "/Session/Start");
assert.deepEqual(Object.fromEntries(url.searchParams), { deviceId: "pc", duration: expected });
console.log(`PASS device_session_${scenario}`);

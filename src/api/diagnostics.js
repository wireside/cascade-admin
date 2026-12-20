import { getSessionIndex } from "@/client/sdk.gen";
import { allPages, devicesApi } from "@/api/devices";

export async function getDiagnosticDevices() {
	const clubs = await devicesApi.locations();
	const devices = await Promise.all(clubs.map(club => devicesApi.devices(club.id)));
	return devices.flat();
}

export async function getDiagnosticSessions() {
	return { items: await allPages(getSessionIndex) };
}

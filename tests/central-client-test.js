import { client } from "@/client/client.gen";
import { registerCentralAuth } from "@/api/centralAuth";

export function configureCentralClient(baseUrl) {
	client.setConfig({ baseUrl });
	registerCentralAuth();
}

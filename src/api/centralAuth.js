import { client } from "@/client/client.gen";

export const authTokenKey = "auth-token";
export const centralUnavailable = response => !response || [502, 503, 504].includes(response.status);

const publicAuthPaths = new Set([
	"/Auth/Login",
	"/Auth/Register",
	"/Auth/ConfirmPhone",
	"/Auth/ResendPhoneCode",
]);

export function registerCentralAuth() {
	client.interceptors.request.use((request, options) => {
		const token = localStorage.getItem(authTokenKey);
		if (token && !publicAuthPaths.has(options.url)) {
			request.headers.set("Authorization", `Bearer ${token}`);
		} else {
			request.headers.delete("Authorization");
		}
		return request;
	});
}

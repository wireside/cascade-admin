import { computed, ref } from "vue";
import { useMutation } from "@pinia/colada";
import {
	postAuthConfirmPhoneMutation,
	postAuthRegisterMutation,
	postAuthResendPhoneCodeMutation,
} from "@/client/@pinia/colada.gen";
import { getAuthMe, postAuthLogin, postAuthLogout } from "@/client/sdk.gen";
import { authTokenKey, centralUnavailable } from "@/api/centralAuth";
import { adminApi } from "@/api/offlineAdmin";
import { devicesApi } from "@/api/devices";

const authUserKey = "auth-user";
const pendingPhoneKey = "pending-phone";

function readJson(key) {
	const value = localStorage.getItem(key);
	if (!value) {
		return null;
	}

	try {
		return JSON.parse(value);
	} catch {
		return null;
	}
}

function normalizeBirthDate(value) {
	if (!value) {
		return null;
	}

	if (value instanceof Date) {
		return value.toISOString();
	}

	if (typeof value === "string") {
		const trimmed = value.trim();
		if (!trimmed) {
			return null;
		}

		if (/^\d{2}\.\d{2}\.\d{4}$/.test(trimmed)) {
			const [day, month, year] = trimmed.split(".");
			return `${year}-${month}-${day}T00:00:00`;
		}

		return trimmed;
	}

	return value;
}

export const useAuthStore = defineStore("auth", () => {
	const token = ref(localStorage.getItem(authTokenKey));
	const user = ref(readJson(authUserKey));
	const pendingPhone = ref(localStorage.getItem(pendingPhoneKey) || "");
	const pendingDevConfirmationCode = ref("");
	const initialized = ref(false);
	const offline = ref(false);

	const isAuthenticated = computed(() => Boolean(initialized.value && (token.value || offline.value) && user.value));
	let bootstrapRequest;
	let restorePending = false;

	const registerMutation = useMutation(postAuthRegisterMutation());
	const confirmPhoneMutation = useMutation(postAuthConfirmPhoneMutation());
	const resendPhoneCodeMutation = useMutation(postAuthResendPhoneCodeMutation());

	function setSession(tokenValue, userValue) {
		restorePending = false;
		if (tokenValue !== token.value || userValue?.id !== user.value?.id) adminApi.clear();
		token.value = tokenValue;
		user.value = userValue;
		offline.value = false;

		localStorage.setItem(authTokenKey, tokenValue);
		localStorage.setItem(authUserKey, JSON.stringify(userValue));
		initialized.value = true;
		if (adminApi.configured && !adminApi.location()) {
			void devicesApi.connections().then(clients => {
				if (token.value === tokenValue && user.value?.id === userValue?.id && Array.isArray(clients)) return adminApi.prepare("", clients);
			}).catch(() => {});
		}
	}

	function clearSession() {
		restorePending = false;
		adminApi.clear();
		token.value = null;
		user.value = null;
		offline.value = false;

		localStorage.removeItem(authTokenKey);
		localStorage.removeItem(authUserKey);
		initialized.value = true;
	}

	function setPendingConfirmation(phone, devConfirmationCode = "") {
		pendingPhone.value = phone || "";
		pendingDevConfirmationCode.value = devConfirmationCode || "";

		if (pendingPhone.value) {
			localStorage.setItem(pendingPhoneKey, pendingPhone.value);
		} else {
			localStorage.removeItem(pendingPhoneKey);
		}
	}

	function clearPendingConfirmation() {
		pendingPhone.value = "";
		pendingDevConfirmationCode.value = "";

		localStorage.removeItem(pendingPhoneKey);
	}

	function bootstrap() {
		if (offline.value && !adminApi.offlineUser()) clearSession();
		if (initialized.value && !restorePending) {
			return;
		}

		if (!token.value) {
			const localUser = adminApi.offlineUser();
			if (localUser) setOfflineSession(localUser);
			else clearSession();
			return;
		}

		bootstrapRequest ??= restoreSession(token.value).finally(() => { bootstrapRequest = undefined; });
		return bootstrapRequest;
	}

	async function restoreSession(savedToken) {
		const { data, response } = await getAuthMe({ throwOnError: false, signal: AbortSignal.timeout(5000) });
		if (token.value !== savedToken) return;
		if (response?.ok && data) {
			setSession(savedToken, data);
		} else if (response?.status === 401) {
			clearSession();
		} else if (centralUnavailable(response) && user.value?.id) {
			initialized.value = true;
			restorePending = true;
		}
	}

	function setOfflineSession(localUser) {
		restorePending = false;
		localStorage.removeItem(authTokenKey);
		localStorage.removeItem(authUserKey);
		token.value = null;
		user.value = localUser;
		offline.value = true;
		initialized.value = true;
	}

	async function register(payload) {
		const response = await registerMutation.mutateAsync({
			body: {
				...payload,
				birthDate: normalizeBirthDate(payload.birthDate),
			},
		});

		if (response.requiresPhoneConfirmation) {
			setPendingConfirmation(response.phone, response.devConfirmationCode);
		}

		return response;
	}

	async function login(payload) {
		const result = await postAuthLogin({ body: payload, throwOnError: false, signal: AbortSignal.timeout(4000) });
		if (adminApi.configured && centralUnavailable(result.response)) {
			try {
				const localUser = await adminApi.login(payload);
				setOfflineSession(localUser);
				clearPendingConfirmation();
				return { isAuthenticated: true, user: localUser };
			} catch (error) {
				throw new Error(error.message === "Auth.InvalidCredentials"
					? "auth.errors.offlineCredentials"
					: "auth.errors.offlineLogin");
			}
		}
		if (!result.response?.ok || !result.data) throw new Error(result.error?.message || "auth.errors.login");
		const response = result.data;

		if (response.requiresPhoneConfirmation) {
			setPendingConfirmation(response.phone, response.devConfirmationCode);
			return response;
		}

		if (response.isAuthenticated) {
			setSession(response.authToken, response.user);
			clearPendingConfirmation();
		}

		return response;
	}

	async function confirmPhone(code) {
		const response = await confirmPhoneMutation.mutateAsync({
			body: {
				phone: pendingPhone.value,
				code,
			},
		});

		if (response.isAuthenticated) {
			setSession(response.authToken, response.user);
			clearPendingConfirmation();
		}

		return response;
	}

	async function resendPhoneCode() {
		if (!pendingPhone.value) {
			throw new Error("auth.errors.missingPhone");
		}

		const response = await resendPhoneCodeMutation.mutateAsync({
			body: {
				phone: pendingPhone.value,
			},
		});

		setPendingConfirmation(response.phone, response.devConfirmationCode);

		return response;
	}

	async function logout() {
		try {
			const adminLogout = adminApi.logout();
			if (token.value) {
				await Promise.all([adminLogout, postAuthLogout({ throwOnError: false, signal: AbortSignal.timeout(5000) })]);
			} else await adminLogout;
		} finally {
			clearSession();
			clearPendingConfirmation();
		}
	}

	return {
		token,
		user,
		pendingPhone,
		pendingDevConfirmationCode,
		initialized,
		offline,
		isAuthenticated,
		setSession,
		clearSession,
		setPendingConfirmation,
		clearPendingConfirmation,
		bootstrap,
		register,
		login,
		confirmPhone,
		resendPhoneCode,
		logout,
	};
});

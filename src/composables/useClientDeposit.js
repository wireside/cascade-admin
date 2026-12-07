import { reactive } from "vue";
import { postUsersDepositBalance } from "@/client/sdk.gen";

export function useClientDeposit() {
	const state = reactive({ target: null, amount: "", saving: false, errorKey: "", errorMessage: "", successName: "" });
	let disposed = false;

	function open(user) {
		if (disposed || state.saving || !user) return;
		Object.assign(state, { target: { id: user.id, userName: user.userName, balance: user.balance }, amount: "", errorKey: "", errorMessage: "", successName: "" });
	}

	function close() {
		if (!state.saving) state.target = null;
	}

	async function submit() {
		if (disposed || !state.target || state.saving) return false;
		const input = String(state.amount ?? "").trim().replace(",", ".");
		const amount = Number(input);
		state.errorMessage = "";
		state.errorKey = "";
		if (!/^\d+(?:\.\d{1,2})?$/.test(input) || amount <= 0 || !Number.isSafeInteger(Math.round(amount * 100))) {
			state.errorKey = "clients.deposit.invalidAmount";
			return false;
		}
		state.saving = true;
		try {
			const result = await postUsersDepositBalance({ query: { id: state.target.id }, body: { amount }, throwOnError: false });
			if (disposed) return false;
			if (!result.response?.ok) {
				state.errorKey = !result.response ? "clients.deposit.uncertain" : result.response.status === 401 ? "clients.deposit.unauthorized"
					: result.response?.status === 403 ? "clients.deposit.forbidden" : "clients.deposit.failed";
				state.errorMessage = typeof result.error?.message === "string" ? result.error.message : "";
				return false;
			}
			state.successName = state.target.userName;
			state.target = null;
			return true;
		} catch {
			if (!disposed) state.errorKey = "clients.deposit.uncertain";
			return false;
		} finally {
			state.saving = false;
		}
	}

	return { state, open, close, submit, dispose: () => { disposed = true; } };
}

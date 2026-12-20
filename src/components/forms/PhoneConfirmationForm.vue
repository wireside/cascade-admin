<template>
	<v-form
		validate-on="submit"
		@submit.prevent="submit"
	>
		<code-confirmation-field v-model="code" />
		<div class="mt-2 text-caption text-disabled">
			{{ $t('auth.codeSent', { phone: authStore.pendingPhone || $t('auth.registrationPhone') }) }}
		</div>
		<div class="text-caption">
			{{ $t('auth.noCode') }}
			<span
				class="cursor-pointer"
				@click="resendCode"
			>
				{{ $t(isResending ? 'auth.sending' : 'auth.resend') }}
			</span>
		</div>
		<div
			v-if="authStore.pendingDevConfirmationCode"
			class="mt-1 text-caption text-medium-emphasis"
		>
			{{ $t('auth.developmentCode', { code: authStore.pendingDevConfirmationCode }) }}
		</div>
		<div
			v-if="successMessage"
			class="mt-2 text-center text-medium-emphasis"
		>
			{{ translateServiceMessage(successMessage) }}
		</div>
		<div
			v-if="errorMessage"
			class="mt-2 text-center text-error"
		>
			{{ translateServiceMessage(errorMessage, $te(errorMessage) ? errorMessage : 'common.errors.request') }}
		</div>
		<div class="mt-4 d-flex justify-center align-center">
			<div class="w-50 pr-1">
				<s-secondary-btn
					class="w-100"
					type="button"
					@click="emit('back')"
				>
					{{ $t('common.back') }}
				</s-secondary-btn>
			</div>
			<div class="w-50 pl-1">
				<s-btn
					class="w-100"
					type="submit"
					:loading="isSubmitting"
					:disabled="!(typeof code === 'string' && code.length === 6)"
				>
					{{ $t('common.confirm') }}
				</s-btn>
			</div>
		</div>
	</v-form>
</template>

<script setup>
	import { translateServiceMessage } from "@/helpers/serviceMessage";
	import SSecondaryBtn from "@/components/_s/buttons/SSecondaryBtn.vue";

	const emit = defineEmits(["done", "back"]);
	const authStore = useAuthStore();

	let code = $ref("");
	let errorMessage = $ref("");
	let successMessage = $ref("");
	let isSubmitting = $ref(false);
	let isResending = $ref(false);

	async function submit(event) {
		errorMessage = "";
		successMessage = "";

		const result = await event;
		if (!result.valid) {
			return;
		}

		isSubmitting = true;

		try {
			const response = await authStore.confirmPhone(code);
			successMessage = response.message;
			if (response.isAuthenticated) emit("done");
		} catch (error) {
			errorMessage = error.message || "auth.errors.confirmPhone";
		} finally {
			isSubmitting = false;
		}
	}

	async function resendCode() {
		errorMessage = "";
		successMessage = "";
		isResending = true;

		try {
			const response = await authStore.resendPhoneCode();
			successMessage = response.message;
		} catch (error) {
			errorMessage = error.message || "auth.errors.resendCode";
		} finally {
			isResending = false;
		}
	}
</script>

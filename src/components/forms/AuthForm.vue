<template>
	<v-form
		validate-on="submit"
		@submit.prevent="submit"
	>
		<phone-field
			v-model="phone"
			allow-email
			:rules="[rules.required(), validateLogin]"
		/>
		<password-field
			v-model="password"
			:rules="[rules.required()]"
			class="mt-2"
		/>
		<div class="mt-4">
			<s-btn
				class="w-100"
				type="submit"
				:loading="isSubmitting"
			>
				{{ $t('auth.login') }}
			</s-btn>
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
			<div class="mt-4 d-flex justify-center">
				<div class="text-disabled">{{ $t('auth.forgotPassword') }}</div>
				<div class="ml-1 cursor-pointer">{{ $t('auth.recoverPassword') }}</div>
			</div>
		</div>
	</v-form>
</template>

<script setup>
	import { translateServiceMessage } from "@/helpers/serviceMessage";
	import { useRules } from "vuetify/labs/rules";

	const emit = defineEmits(["done", "confirmation"]);

	const rules = useRules();
	const authStore = useAuthStore();

	let phone = $ref("");
	let password = $ref("");
	let errorMessage = $ref("");
	let successMessage = $ref("");
	let isSubmitting = $ref(false);

	function validateLogin(value) {
		const login = value?.trim() || "";
		if (login.includes("@")) return rules.email()(login);
		const digits = login.replace(/[\s()+-]/g, "").replace(/^[78](?=\d{10}$)/, "");
		return rules.phone()(digits);
	}

	async function submit(event) {
		errorMessage = "";
		successMessage = "";

		const result = await event;
		if (!result.valid) {
			return;
		}

		isSubmitting = true;

		try {
			const response = await authStore.login({
				phone: phone.trim(),
				password,
			});

			successMessage = response.message;

			if (response.requiresPhoneConfirmation) {
				emit("confirmation");
				return;
			}

			if (response.isAuthenticated) emit("done");
		} catch (error) {
			errorMessage = error.message || "auth.errors.login";
		} finally {
			isSubmitting = false;
		}
	}
</script>

<template>
	<v-dialog
		v-if="model.state.target"
		:model-value="true"
		:persistent="model.state.saving"
		max-width="460"
		:aria-label="t('clients.deposit.title')"
		@update:model-value="!$event && model.close()"
	>
		<v-card class="pa-6 bg-panel" rounded="lg">
			<form class="d-flex flex-column ga-4" @submit.prevent="submit">
				<h2 class="text-h6">{{ t('clients.deposit.title') }}</h2>
				<div class="font-weight-bold text-break">{{ model.state.target.userName }}</div>
				<div>{{ t('clients.deposit.currentBalance') }}: {{ n(model.state.target.balance, 'price') }} ₽</div>
				<v-text-field
					v-model="model.state.amount"
					:label="t('clients.deposit.amount')"
					:aria-label="t('clients.deposit.amount')"
					:disabled="model.state.saving"
					:error="model.state.errorKey === 'clients.deposit.invalidAmount'"
					inputmode="decimal"
					suffix="₽"
					autofocus
					hide-details
				/>
				<v-alert v-if="model.state.errorKey" type="error" variant="tonal" role="alert">
					{{ translateServiceMessage(model.state.errorMessage, model.state.errorKey) }}
				</v-alert>
				<div class="d-flex justify-end ga-2 flex-wrap">
					<v-btn :disabled="model.state.saving" @click="model.close()">{{ t('clients.deposit.cancel') }}</v-btn>
					<v-btn type="submit" color="primary" :aria-label="t('clients.deposit.confirm')" :loading="model.state.saving" :disabled="model.state.saving">
						{{ t('clients.deposit.confirm') }}
					</v-btn>
				</div>
			</form>
		</v-card>
	</v-dialog>
</template>

<script setup>
	import { useI18n } from "vue-i18n";
	import { translateServiceMessage } from "@/helpers/serviceMessage";

	const { t, n } = useI18n();
	const props = defineProps({ model: { type: Object, required: true } });
	const emit = defineEmits(["saved"]);

	async function submit() {
		if (await props.model.submit()) emit("saved");
	}
</script>

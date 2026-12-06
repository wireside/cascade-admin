<template>
	<v-dialog :model-value="true" :persistent="pending" max-width="580" @update:model-value="!$event && emit('close')">
		<v-card color="menu" rounded="xl" :title="t(`power.${selection.action}`)">
			<v-card-text class="d-flex flex-column ga-3">
				<v-progress-linear v-if="pending" indeterminate />
				<v-alert v-if="error" type="error" variant="tonal" density="compact" role="alert">{{ error }}</v-alert>
				<ul v-if="preview" class="ps-5 overflow-y-auto" style="max-height: 45vh">
					<li v-for="target in preview.targets" :key="target.deviceId" class="py-1">
						{{ target.name }}
						<span v-if="results"> · {{ formatResult(results.get(target.deviceId)) }}</span>
						<span v-else-if="target.requiresSessionConfirmation" class="text-warning"> · {{ t('power.hasSession') }}</span>
					</li>
				</ul>
				<label v-if="needsConfirmation && !results && !error" class="d-flex align-center ga-2">
					<input v-model="acknowledged" type="checkbox" :disabled="pending" />
					{{ t('power.acknowledge') }}
				</label>
			</v-card-text>
			<v-card-actions>
				<v-spacer />
				<v-btn color="white" variant="tonal" :disabled="pending" @click="emit('close')">{{ t(results || error ? 'power.close' : 'power.cancel') }}</v-btn>
				<v-btn v-if="preview && !results && !error" color="primary" :loading="pending" :disabled="needsConfirmation && !acknowledged"
					@click="execute">{{ t('power.execute') }}</v-btn>
			</v-card-actions>
		</v-card>
	</v-dialog>
</template>

<script setup>
	import { computed, onMounted, ref } from "vue";
	import { useI18n } from "vue-i18n";
	import { deviceOperations } from "@/api/deviceOperations";

	const props = defineProps({ selection: { type: Object, required: true } });
	const emit = defineEmits(["close", "executed"]);
	const { t, te } = useI18n();
	const preview = ref(null), results = ref(null), error = ref("");
	const pending = ref(true), acknowledged = ref(false);
	const needsConfirmation = computed(() => Boolean(preview.value?.confirmedSessions.length));

	function formatResult(result) {
		const message = te(result?.message ?? "") ? result.message : "DevicePower.Unconfirmed";
		const mac = result?.macAddress;
		return t(message) + (message === "DevicePower.WakeMacSaved" && mac ? " · " + (mac.match(/^[\da-f]{12}$/i) ? mac.match(/../g).join(":") : mac) : "");
	}

	async function run(operation) {
		pending.value = true;
		try {
			await operation();
		} catch (cause) {
			const key = cause.message?.startsWith("DevicePower.") ? cause.message : `power.errors.${cause.message}`;
			error.value = t(te(key) ? key : "power.errors.request");
		} finally {
			pending.value = false;
		}
	}

	onMounted(() => run(async () => { preview.value = await deviceOperations.previewPower(props.selection); }));

	async function execute() {
		if (pending.value || !preview.value || results.value || error.value || (needsConfirmation.value && !acknowledged.value)) return;
		await run(async () => {
			const response = await deviceOperations.executePower(props.selection, preview.value.confirmedSessions);
			results.value = new Map(Array.isArray(response) ? response.filter(Boolean).map(result => [result.deviceId, result]) : []);
			emit("executed", response);
		});
	}
</script>

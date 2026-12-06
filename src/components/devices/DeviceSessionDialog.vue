<template>
	<v-dialog :model-value="true" :persistent="saving" max-width="480" @update:model-value="!$event && emit('close')">
		<v-card color="menu" rounded="xl" :title="t('deviceSessions.title')" :subtitle="device.name">
			<v-card-text class="d-flex flex-column ga-3">
				<v-progress-linear v-if="loading" indeterminate />
				<v-alert v-if="error" type="error" variant="tonal" density="compact" role="alert">{{ error }}</v-alert>
				<v-alert v-if="notice" type="success" variant="tonal" density="compact" role="status">{{ notice }}</v-alert>
				<template v-if="ready">
					<v-alert v-if="device.online !== true" type="warning" variant="tonal" density="compact">{{ t('deviceSessions.offline') }}</v-alert>
					<template v-if="session">
						<p>{{ t('deviceSessions.status') }}: {{ t(`deviceSessions.states.${status}`) }}</p>
						<p v-if="status === 'completed'">{{ t('deviceSessions.completedHint') }}</p>
						<p v-else>{{ t('deviceSessions.savedDuration') }}: {{ session.duration }}</p>
					</template>
					<template v-else>
						<p>{{ t('deviceSessions.none') }}</p>
						<v-text-field v-model="minutes" :label="t('deviceSessions.minutes')" :disabled="saving" inputmode="numeric" density="compact" hide-details
							@keydown.enter.prevent="change('start')" />
					</template>
					<v-alert v-if="confirmFinish" type="warning" variant="tonal" density="compact">
						{{ t(status === 'completed' ? 'deviceSessions.deleteRecordWarning' : 'deviceSessions.finishWarning') }}
					</v-alert>
				</template>
			</v-card-text>
			<v-card-actions class="justify-end flex-wrap">
				<v-btn variant="text" :disabled="saving" @click="emit('close')">{{ label('close') }}</v-btn>
				<v-btn variant="text" :disabled="loading || saving" @click="refresh">{{ label('refresh') }}</v-btn>
				<template v-if="ready">
					<template v-if="confirmFinish">
						<v-btn variant="text" :disabled="saving" @click="confirmFinish = false">{{ label('cancel') }}</v-btn>
						<v-btn color="error" :loading="saving" @click="change('finish')">{{ label(status === 'completed' ? 'confirmDeleteRecord' : 'confirmFinish') }}</v-btn>
					</template>
					<template v-else>
						<v-btn v-if="!session" color="primary" :disabled="device.online !== true || saving" @click="change('start')">{{ label('start') }}</v-btn>
						<v-btn v-if="status === 'active'" color="primary" :disabled="saving" @click="change('pause')">{{ label('pause') }}</v-btn>
						<v-btn v-if="status === 'paused'" color="primary" :disabled="device.online !== true || saving" @click="change('resume')">{{ label('resume') }}</v-btn>
						<v-btn v-if="session" color="error" :disabled="saving" @click="confirmFinish = true">{{ label(status === 'completed' ? 'deleteRecord' : 'finish') }}</v-btn>
					</template>
				</template>
			</v-card-actions>
		</v-card>
	</v-dialog>
</template>

<script setup>
	import { computed, onMounted, ref } from "vue";
	import { useI18n } from "vue-i18n";
	import { deviceOperations, isSessionCompleted } from "@/api/deviceOperations";
	import { useDeviceCatalogStore } from "@/store/deviceCatalog";

	const props = defineProps({ device: { type: Object, required: true }, finish: Boolean });
	const emit = defineEmits(["close"]);
	const store = useDeviceCatalogStore();
	const { t, te } = useI18n();
	const label = action => t(`deviceSessions.actions.${action}`);
	const session = ref(null), minutes = ref("60"), error = ref(""), notice = ref("");
	const ready = ref(false), loading = ref(true), saving = ref(false), confirmFinish = ref(false);
	const status = computed(() => !session.value ? "" : isSessionCompleted(session.value, props.device.completedTimerEndsAtUtc)
		? "completed" : session.value.status === 1 ? "active" : "paused");

	function showError(cause) {
		const key = `deviceSessions.errors.${cause.message}`;
		error.value = t(te(key) ? key : "deviceSessions.errors.request");
	}

	async function refresh() {
		loading.value = true;
		ready.value = false;
		confirmFinish.value = false;
		error.value = "";
		try {
			const [value] = await Promise.all([deviceOperations.session(props.device.id), store.refreshConnections()]);
			session.value = value;
			store.setDeviceSession(props.device.id, value);
			ready.value = true;
		} catch (cause) {
			showError(cause);
		} finally {
			loading.value = false;
		}
	}

	onMounted(async () => {
		await refresh();
		confirmFinish.value = props.finish && ready.value && Boolean(session.value);
	});

	async function change(action) {
		if (!ready.value || saving.value || (action === "start" || action === "resume") && props.device.online !== true) return;
		saving.value = true;
		error.value = "";
		notice.value = "";
		try {
			await deviceOperations.changeSession(action, props.device.id, session.value?.id, minutes.value);
			notice.value = t(`deviceSessions.notices.${action}`);
			await refresh();
		} catch (cause) {
			showError(cause);
			if (cause.message !== "duration") ready.value = false;
		} finally {
			saving.value = false;
		}
	}
</script>

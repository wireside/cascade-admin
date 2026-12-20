<template>
	<div class="test-page">
		<div class="test-page__backdrop" />

		<v-container
			fluid
			class="test-page__container"
		>
			<div class="test-page__hero">
				<div>
					<h1 class="test-page__title">Test</h1>
				</div>

				<div class="test-page__hero-actions">
					<connection-status class="align-self-center" />
					<v-btn
						color="white"
						variant="tonal"
						:loading="loading"
						prepend-icon="arrow-clockwise"
						@click="reloadData"
					>
						{{ $t('diagnostics.refresh') }}
					</v-btn>
				</div>
			</div>

			<v-alert v-if="errorMessage" type="error" variant="tonal" class="mb-4">{{ $t(errorMessage) }}</v-alert>
			<div class="test-page__sections">
				<section class="test-section">
					<div class="test-section__header">
						<div>
							<div class="test-section__title">{{ $t('diagnostics.online') }}</div>
						</div>
					</div>

					<v-row>
						<v-col
							v-for="machine in onlineMachines"
							:key="machine.key"
							cols="12"
							md="6"
							xl="4"
						>
							<v-card
								class="machine-card"
								:class="machineCardClass(machine)"
								variant="tonal"
							>
								<v-card-item>
									<template #prepend>
										<div class="machine-card__avatar">
											<v-icon
												icon="sidebar"
												size="20"
											/>
										</div>
									</template>

									<v-card-title class="machine-card__title">
										{{ machine.title }}
									</v-card-title>
								</v-card-item>

								<v-card-text class="machine-card__body">
									<div class="machine-card__meta">
										<div class="machine-card__meta-row">
											<span>{{ $t('diagnostics.device') }}</span>
											<strong>{{ machine.clientName }}</strong>
										</div>
										<div class="machine-card__meta-row">
											<span>HWID</span>
											<strong class="machine-card__mono">{{ machine.fingerprint }}</strong>
										</div>
										<div class="machine-card__meta-row">
											<span>{{ $t('diagnostics.location') }}</span>
											<strong>{{ machine.locationName }}</strong>
										</div>
										<div class="machine-card__meta-row">
											<span>{{ $t('diagnostics.lastPing') }}</span>
											<strong>{{ formatDateTime(machine.lastPingAtUtc) }}</strong>
										</div>
										<div
											v-if="machine.session"
											class="machine-card__meta-row"
										>
											<span>{{ $t('diagnostics.remaining') }}</span>
											<strong>{{ formatSessionRemaining(machine.session) }}</strong>
										</div>
									</div>
								</v-card-text>

								<v-divider />

								<v-card-actions class="machine-card__actions">
									<v-btn
										v-if="!machine.device"
										color="warning"
										variant="flat"
										prepend-icon="link"
										:loading="actionKey === `bind:${machine.fingerprint}`"
										@click="openBindDialog(machine)"
									>
										{{ $t('diagnostics.bind') }}
									</v-btn>

									<template v-else>
										<v-btn
											color="error"
											variant="tonal"
											prepend-icon="link-break"
											:loading="actionKey === `unbind:${machine.device.id}`"
											@click="unbindDevice(machine.device.id)"
										>
											{{ $t('diagnostics.unbind') }}
										</v-btn>

										<v-btn
											v-if="!machine.session"
											color="primary"
											variant="flat"
											prepend-icon="clock"
											:disabled="!machine.device || !sessionsAvailable"
											@click="openSessionDialog(machine)"
										>
											{{ $t('diagnostics.newSession') }}
										</v-btn>

										<v-btn
											v-if="machine.session?.status === 1"
											color="warning"
											variant="tonal"
											prepend-icon="stop"
											:loading="actionKey === `pause:${machine.session.id}`"
											@click="pauseSession(machine.session.id)"
										>
											{{ $t('diagnostics.pause') }}
										</v-btn>

										<v-btn
											v-if="machine.session?.status === 0"
											color="success"
											variant="tonal"
											prepend-icon="play"
											:loading="actionKey === `resume:${machine.session.id}`"
											@click="resumeSession(machine.session.id)"
										>
											{{ $t('diagnostics.resume') }}
										</v-btn>

										<v-btn
											v-if="machine.session"
											color="error"
											variant="text"
											prepend-icon="trash"
											:loading="actionKey === `session-delete:${machine.session.id}`"
											@click="deleteSession(machine.session.id)"
										>
											{{ $t('diagnostics.deleteSession') }}
										</v-btn>
									</template>
								</v-card-actions>
							</v-card>
						</v-col>

						<v-col
							v-if="!onlineMachines.length && !loading"
							cols="12"
						>
							<v-sheet class="test-empty"></v-sheet>
						</v-col>
					</v-row>
				</section>

				<section class="test-section">
					<div class="test-section__header">
						<div>
							<div class="test-section__title">{{ $t('diagnostics.offline') }}</div>
						</div>
					</div>

					<v-row>
						<v-col
							v-for="machine in offlineMachines"
							:key="machine.key"
							cols="12"
							md="6"
							xl="4"
						>
							<v-card
								class="machine-card machine-card--offline"
								variant="tonal"
							>
								<v-card-item>
									<template #prepend>
										<div class="machine-card__avatar machine-card__avatar--offline">
											<v-icon
												icon="monitor-off"
												size="20"
											/>
										</div>
									</template>

									<v-card-title class="machine-card__title">
										{{ machine.title }}
									</v-card-title>
								</v-card-item>

								<v-card-text class="machine-card__body">
									<div class="machine-card__meta">
										<div class="machine-card__meta-row">
											<span>Id</span>
											<strong>{{ machine.device.id }}</strong>
										</div>
										<div class="machine-card__meta-row">
											<span>{{ $t('diagnostics.created') }}</span>
											<strong>{{ formatDateTime(machine.device.createdAt) }}</strong>
										</div>
										<div
											v-if="machine.session"
											class="machine-card__meta-row"
										>
											<span>{{ $t('diagnostics.session') }}</span>
											<strong>{{ formatSessionRemaining(machine.session) }}</strong>
										</div>
									</div>
								</v-card-text>

								<v-divider />

								<v-card-actions class="machine-card__actions">
									<v-btn
										v-if="machine.session"
										color="error"
										variant="text"
										prepend-icon="trash"
										:loading="actionKey === `session-delete:${machine.session.id}`"
										@click="deleteSession(machine.session.id)"
									>
										{{ $t('diagnostics.deleteSession') }}
									</v-btn>

									<v-btn
										color="error"
										variant="tonal"
										prepend-icon="link-break"
										:loading="actionKey === `unbind:${machine.device.id}`"
										@click="unbindDevice(machine.device.id)"
									>
										{{ $t('diagnostics.unbind') }}
									</v-btn>
								</v-card-actions>
							</v-card>
						</v-col>

						<v-col
							v-if="!offlineMachines.length && !loading"
							cols="12"
						>
							<v-sheet class="test-empty">
								<div class="test-empty__title">{{ $t('diagnostics.noOffline') }}</div>
								<div class="test-empty__text">{{ $t('diagnostics.allConnected') }}</div>
							</v-sheet>
						</v-col>
					</v-row>
				</section>
			</div>
		</v-container>

		<v-dialog
			v-model="bindDialog.open"
			max-width="440"
		>
			<v-card>
				<v-card-title>{{ $t('diagnostics.registerDevice') }}</v-card-title>
				<v-card-text>
					<div class="mb-4 text-medium-emphasis">
						Fingerprint:
						<span class="machine-card__mono">{{ bindDialog.fingerprint }}</span>
					</div>
					<v-text-field
						v-model="bindDialog.name"
						:label="$t('diagnostics.deviceName')"
						variant="outlined"
						hide-details="auto"
					/>
				</v-card-text>
				<v-card-actions>
					<v-spacer />
					<v-btn
						variant="text"
						@click="bindDialog.open = false"
					>
						{{ $t('diagnostics.cancel') }}
					</v-btn>
					<v-btn
						color="warning"
						variant="flat"
						:loading="actionKey === `bind:${bindDialog.fingerprint}`"
						@click="submitBind"
					>
						{{ $t('diagnostics.bind') }}
					</v-btn>
				</v-card-actions>
			</v-card>
		</v-dialog>

		<v-dialog
			v-model="sessionDialog.open"
			max-width="440"
		>
			<v-card>
				<v-card-title>{{ $t('diagnostics.newSession') }}</v-card-title>
				<v-card-text>
					<div class="mb-4 text-medium-emphasis">
						{{ sessionDialog.title }}
					</div>
					<v-text-field
						v-model="sessionDialog.durationMinutes"
						type="number"
						min="1"
						:label="$t('diagnostics.duration')"
						variant="outlined"
						hide-details="auto"
					/>
				</v-card-text>
				<v-card-actions>
					<v-spacer />
					<v-btn
						variant="text"
						@click="sessionDialog.open = false"
					>
						{{ $t('diagnostics.cancel') }}
					</v-btn>
					<v-btn
						color="primary"
						variant="flat"
						:loading="actionKey === `start:${sessionDialog.deviceId}`"
						@click="submitSession"
					>
						{{ $t('diagnostics.start') }}
					</v-btn>
				</v-card-actions>
			</v-card>
		</v-dialog>
	</div>
</template>

<route lang="yaml">
meta:
  layout: auth
  title: Test
</route>

<script setup>
	import { useI18n } from "vue-i18n";
	import { getDiagnosticDevices, getDiagnosticSessions } from "@/api/diagnostics";
	import { durationFromMinutes, durationToMilliseconds } from "@/api/deviceOperations";
	import {
		deleteDeviceDeleteMutation,
		deleteSessionDeleteMutation,
		getAdminIndexQuery,
		getClientIndexQuery,
		getClientIndexQueryKey,
		getSessionIndexQuery,
		getSessionIndexQueryKey,
		postClientRegisterMutation,
		postSessionPauseMutation,
		postSessionResumeMutation,
		postSessionStartMutation,
	} from "@/client/@pinia/colada.gen";
	import { useMutation, useQuery, useQueryCache } from "@pinia/colada";

	const { t } = useI18n();
	const { data: adminsData, refetch: adminsRefetch } = useQuery(getAdminIndexQuery());

	const { data: clientsData, refetch: clientsRefetch } = useQuery(getClientIndexQuery());

	const { data: sessionsData, refetch: sessionsRefetch } = useQuery({
		...getSessionIndexQuery(), query: getDiagnosticSessions,
	});

	const queryCache = useQueryCache();
	const { mutateAsync: registerClient } = useMutation(postClientRegisterMutation());
	const { mutateAsync: startSession } = useMutation(postSessionStartMutation());
	const { mutateAsync: deleteDevice } = useMutation(deleteDeviceDeleteMutation());
	const { mutateAsync: pause } = useMutation(postSessionPauseMutation());
	const { mutateAsync: resume } = useMutation(postSessionResumeMutation());
	const { mutateAsync: finish } = useMutation(deleteSessionDeleteMutation());

	const loading = ref(false);
	const sessionsAvailable = ref(false);
	const errorMessage = ref("");
	const actionKey = ref("");
	const devices = ref([]);
	const now = ref(Date.now());
	let refreshTimerId = 0;
	let reloadTimerId = 0;

	const bindDialog = reactive({
		open: false,
		fingerprint: "",
		name: "",
	});

	const sessionDialog = reactive({
		open: false,
		deviceId: "",
		title: "",
		durationMinutes: 60,
	});

	const snackbar = reactive({
		open: false,
		text: "",
	});

	const admins = computed(() => ensureArray(adminsData.value));

	const clients = computed(() => ensureArray(clientsData.value));

	const sessions = computed(() => ensureArray(sessionsData.value?.items));

	const sessionByDeviceId = computed(() => {
		return new Map(sessions.value.map((session) => [session.deviceId, session]));
	});

	const onlineMachines = computed(() => {
		return clients.value.map((client) => ({
			key: `online:${client.fingerprint}`,
			title: client.device?.name || client.clientName,
			subtitle: client.device ? t("diagnostics.linked") : t("diagnostics.newClient"),
			clientName: client.clientName,
			fingerprint: client.fingerprint,
			locationName: client.locationName,
			lastPingAtUtc: client.lastPingAtUtc,
			device: client.device || null,
			session: client.device ? sessionByDeviceId.value.get(client.device.id) || null : null,
		}));
	});

	const offlineMachines = computed(() => {
		const onlineDeviceIds = new Set(clients.value.map((client) => client.device?.id).filter(Boolean));

		return devices.value
			.filter((device) => !onlineDeviceIds.has(device.id))
			.map((device) => ({
				key: `offline:${device.id}`,
				title: device.name,
				subtitle: t("diagnostics.savedDevice"),
				device,
				session: sessionByDeviceId.value.get(device.id) || null,
			}));
	});

	onMounted(() => {
		reloadData();

		refreshTimerId = window.setInterval(() => {
			now.value = Date.now();
		}, 1000);

		reloadTimerId = window.setInterval(() => {
			reloadData({ silent: true });
		}, 4000);
	});

	onBeforeUnmount(() => {
		window.clearInterval(refreshTimerId);
		window.clearInterval(reloadTimerId);
	});

	async function loadDevices() {
		devices.value = await getDiagnosticDevices();
	}

	async function reloadData({ silent = false } = {}) {
		if (loading.value) return;
		loading.value = true;
		if (!silent) {
			errorMessage.value = "";
		}

		try {
			await Promise.all([adminsRefetch(true), clientsRefetch(true), sessionsRefetch(true)]);
			sessionsAvailable.value = true;

			if (!silent) await loadDevices();
			errorMessage.value = "";
		} catch {
			sessionsAvailable.value = false;
			errorMessage.value = "diagnostics.loadFailed";
		} finally {
			loading.value = false;
		}
	}

	function ensureArray(value) {
		if (Array.isArray(value)) {
			return value;
		}

		return value ? [value] : [];
	}

	function machineCardClass(machine) {
		if (!machine.device) {
			return "machine-card--new";
		}

		if (machine.session?.status === 1) {
			return "machine-card--active";
		}

		if (machine.session?.status === 0) {
			return "machine-card--paused";
		}

		return "machine-card--bound";
	}

	function sessionLabel(session) {
		if (!session) {
			return t("diagnostics.noSession");
		}

		return session.status === 1 ? t("diagnostics.active") : t("diagnostics.paused");
	}

	function sessionTone(session) {
		if (!session) {
			return "grey";
		}

		return session.status === 1 ? "primary" : "warning";
	}

	function formatDateTime(value) {
		if (!value) {
			return "—";
		}

		return new Intl.DateTimeFormat("ru-RU", {
			day: "2-digit",
			month: "2-digit",
			hour: "2-digit",
			minute: "2-digit",
			second: "2-digit",
		}).format(new Date(value));
	}

	function formatSessionRemaining(session) {
		if (!session) {
			return "—";
		}

		let remainingMilliseconds = durationToMilliseconds(session.duration);
		if (!Number.isFinite(remainingMilliseconds)) return "—";

		if (session.status === 1) {
			remainingMilliseconds -= now.value - Date.parse(session.statusChangedAt);
		}

		const clamped = Math.max(0, remainingMilliseconds);
		const totalSeconds = Math.floor(clamped / 1000);
		const days = Math.floor(totalSeconds / 86400);
		const hours = Math.floor(totalSeconds / 3600) % 24;
		const minutes = Math.floor((totalSeconds % 3600) / 60);
		const seconds = totalSeconds % 60;

		const time = [hours, minutes, seconds].map((part) => String(part).padStart(2, "0")).join(":");
		return days ? `${days}.${time}` : time;
	}

	function openBindDialog(machine) {
		bindDialog.fingerprint = machine.fingerprint;
		bindDialog.name = machine.clientName;
		bindDialog.open = true;
	}

	function openSessionDialog(machine) {
		sessionDialog.deviceId = machine.device.id;
		sessionDialog.title = machine.title;
		sessionDialog.durationMinutes = 60;
		sessionDialog.open = true;
	}

	async function submitBind() {
		const fingerprint = bindDialog.fingerprint;

		await runAction(`bind:${fingerprint}`, async () => {
			await registerClient({
				query: {
					fingerprint,
					name: bindDialog.name,
				},
			});
			await queryCache.invalidateQueries({ key: getClientIndexQueryKey() });

			bindDialog.open = false;
			showSnackbar("Устройство привязано");
		});
	}

	async function submitSession() {
		const deviceId = sessionDialog.deviceId;
		let duration;
		try {
			duration = durationFromMinutes(sessionDialog.durationMinutes);
		} catch {
			errorMessage.value = "diagnostics.invalidDuration";
			return;
		}
		await runAction(`start:${deviceId}`, async () => {
			await startSession({
				query: {
					deviceId,
					duration,
				},
			});
			await refreshSessions();

			sessionDialog.open = false;
			showSnackbar("Сессия запущена");
		});
	}

	async function unbindDevice(deviceId) {
		await runAction(`unbind:${deviceId}`, async () => {
			await deleteDevice({
				query: {
					id: deviceId,
				},
			});
			await queryCache.invalidateQueries({ key: getClientIndexQueryKey() });
			await refreshSessions();
			await loadDevices();

			showSnackbar("Устройство отвязано");
		});
	}

	async function pauseSession(sessionId) {
		await runAction(`pause:${sessionId}`, async () => {
			await pause({
				query: {
					id: sessionId,
				},
			});
			await refreshSessions();

			showSnackbar("Сессия поставлена на паузу");
		});
	}

	async function resumeSession(sessionId) {
		await runAction(`resume:${sessionId}`, async () => {
			await resume({
				query: {
					id: sessionId,
				},
			});
			await refreshSessions();

			showSnackbar("Сессия продолжена");
		});
	}

	async function deleteSession(sessionId) {
		await runAction(`session-delete:${sessionId}`, async () => {
			await finish({
				query: {
					id: sessionId,
				},
			});
			await refreshSessions();

			showSnackbar("Сессия удалена");
		});
	}

	async function refreshSessions() {
		await queryCache.invalidateQueries({ key: getSessionIndexQueryKey() }, false);
		sessionsAvailable.value = false;
		await sessionsRefetch(true);
		sessionsAvailable.value = true;
	}

	async function runAction(key, action) {
		if (actionKey.value) return;
		actionKey.value = key;
		errorMessage.value = "";

		try {
			await action();
		} catch {
			errorMessage.value = "diagnostics.operationFailed";
		} finally {
			actionKey.value = "";
		}
	}

	function showSnackbar(text) {
		snackbar.text = text;
		snackbar.open = true;
	}
</script>

<style scoped lang="scss">
	.test-page {
		min-height: 100vh;
		position: relative;
		background:
			radial-gradient(circle at top left, rgba(171, 244, 62, 0.08), transparent 22%),
			radial-gradient(circle at bottom right, rgba(37, 127, 249, 0.08), transparent 18%), #090909;
		color: rgba(255, 255, 255, 0.96);
	}

	.test-page__backdrop {
		position: absolute;
		inset: 0;
		background: linear-gradient(180deg, rgba(9, 9, 9, 0.72), rgba(9, 9, 9, 0.92));
	}

	.test-page__container {
		position: relative;
		z-index: 1;
		padding: 40px 32px 56px;
		max-width: 1680px;
	}

	.test-page__hero {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 24px;
		margin-bottom: 28px;
	}

	.test-page__eyebrow {
		font-size: 12px;
		text-transform: uppercase;
		letter-spacing: 0.16em;
		color: rgba(255, 255, 255, 0.42);
		margin-bottom: 14px;
	}

	.test-page__title {
		margin: 0;
		font-size: clamp(32px, 4vw, 52px);
		line-height: 0.96;
		font-weight: 700;
	}

	.test-page__subtitle {
		margin: 14px 0 0;
		max-width: 620px;
		font-size: 16px;
		line-height: 1.5;
		color: rgba(255, 255, 255, 0.64);
	}

	.test-page__hero-actions {
		display: flex;
		flex-wrap: wrap;
		justify-content: flex-end;
		gap: 10px;
	}

	.test-page__sections {
		display: grid;
		gap: 28px;
	}

	.test-section__header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 16px;
		margin-bottom: 14px;
	}

	.test-section__title {
		font-size: 24px;
		font-weight: 600;
		line-height: 1.1;
	}

	.test-section__caption {
		margin-top: 6px;
		font-size: 14px;
		color: rgba(255, 255, 255, 0.5);
	}

	.machine-card {
		height: 100%;
		border: 1px solid rgba(255, 255, 255, 0.08);
		background: rgba(17, 17, 17, 0.72);
		backdrop-filter: blur(12px);
	}

	.machine-card--new {
		border-color: rgba(244, 187, 62, 0.4);
	}

	.machine-card--bound {
		border-color: rgba(114, 172, 255, 0.28);
	}

	.machine-card--active {
		border-color: rgba(37, 127, 249, 0.5);
		box-shadow: inset 0 0 0 1px rgba(37, 127, 249, 0.18);
	}

	.machine-card--paused {
		border-color: rgba(244, 187, 62, 0.42);
	}

	.machine-card--offline {
		border-color: rgba(255, 255, 255, 0.06);
	}

	.machine-card__avatar {
		width: 40px;
		height: 40px;
		border-radius: 12px;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		background: rgba(37, 127, 249, 0.18);
		color: #9fc5ff;
	}

	.machine-card__avatar--offline {
		background: rgba(255, 255, 255, 0.08);
		color: rgba(255, 255, 255, 0.72);
	}

	.machine-card__title {
		font-size: 20px;
		font-weight: 600;
		line-height: 1.1;
	}

	.machine-card__subtitle {
		color: rgba(255, 255, 255, 0.52);
	}

	.machine-card__body {
		display: grid;
		gap: 16px;
	}

	.machine-card__chips {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}

	.machine-card__meta {
		display: grid;
		gap: 10px;
	}

	.machine-card__meta-row {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 16px;
		font-size: 14px;
	}

	.machine-card__meta-row span {
		color: rgba(255, 255, 255, 0.48);
	}

	.machine-card__meta-row strong {
		color: rgba(255, 255, 255, 0.94);
		text-align: right;
		font-weight: 500;
	}

	.machine-card__mono {
		font-family: ui-monospace, SFMono-Regular, SFMono-Regular, Consolas, "Liberation Mono", Menlo, monospace;
		font-size: 12px;
		letter-spacing: 0.02em;
	}

	.machine-card__actions {
		flex-wrap: wrap;
		gap: 8px;
		padding: 14px 16px 16px;
	}

	.test-empty {
		padding: 28px;
		border-radius: 20px;
		border: 1px dashed rgba(255, 255, 255, 0.14);
		background: rgba(255, 255, 255, 0.03);
	}

	.test-empty__title {
		font-size: 18px;
		font-weight: 600;
		margin-bottom: 6px;
	}

	.test-empty__text {
		color: rgba(255, 255, 255, 0.56);
	}

	@media (max-width: 959px) {
		.test-page__container {
			padding: 28px 18px 40px;
		}

		.test-page__hero {
			flex-direction: column;
		}

		.test-page__hero-actions {
			justify-content: flex-start;
		}
	}
</style>

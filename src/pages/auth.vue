<template>
	<div
		class="w-100 h-screen"
		:style="{ background: 'url(' + background + ') no-repeat center center / cover' }"
	>
		<video
			:src="backgroundVideo"
			class="position-cover h-screen"
			style="width: 100vw; height: 100vh; object-fit: cover"
			autoplay
			muted
			loop
			playsinline
		/>
		<div class="position-cover background-cover w-100 h-100 d-flex justify-center align-center">
			<div class="auth-card w-100 pa-10">
				<div class="w-100 d-flex align-center justify-center">
					<div>
						<v-img
							src="@/assets/images/auth-logo.svg"
							width="auto"
						/>
					</div>
				</div>
				<template v-if="!authStore.isAuthenticated || centralSignIn || reserveTariffSignIn">
					<v-window
						v-model="currentStep"
						class="mt-4"
					>
						<v-window-item>
							<div class="d-flex align-center justify-center">
								<div
									class="mr-1 cursor-pointer transition-color text-body-large"
									:class="{ 'text-disabled': currentTab !== 'auth' }"
									@click="currentTab = 'auth'"
								>
									{{ $t('auth.title') }}
								</div>
								<div
									class="ml-1 cursor-pointer transition-color text-body-large"
									:class="{ 'text-disabled': currentTab !== 'registration' }"
									@click="currentTab = 'registration'"
								>
									{{ $t('auth.registration') }}
								</div>
							</div>
						</v-window-item>
						<v-window-item>
							<div class="d-flex align-center justify-center text-body-large">
								<div>{{ $t('auth.phoneConfirmation') }}</div>
							</div>
						</v-window-item>
					</v-window>
					<v-window
						v-model="currentTab"
						class="mt-4"
					>
						<v-window-item value="auth">
							<auth-form
								@confirmation="openConfirmation()"
								@done="finishSignIn"
							/>
						</v-window-item>
						<v-window-item value="registration">
							<registration-form @done="openConfirmation()" />
						</v-window-item>
						<v-window-item value="confirmation">
							<phone-confirmation-form
								@back="goBackToRegistration()"
								@done="finishSignIn"
							/>
						</v-window-item>
					</v-window>
					<div class="d-flex justify-center mt-4"><language-select /></div>
				</template>
			</div>
		</div>
	</div>
</template>

<route lang="yaml">
meta:
  layout: auth
</route>

<script setup>
	import { useRoute, useRouter } from "vue-router";
	import background from "@/assets/images/auth-background.png";
	import backgroundVideo from "@/assets/videos/auth-background.webm";

	const authStore = useAuthStore();
	const router = useRouter();
	const route = useRoute();
	const centralSignIn = $computed(() => authStore.offline && route.query.central === "1");
	const reserveTariffSignIn = $computed(() => route.query.admin === "tariffs");
	let currentStep = $ref(0);
	let currentTab = $ref("auth");

	watch(
		() => [authStore.isAuthenticated, authStore.pendingPhone, centralSignIn, reserveTariffSignIn],
		async ([authenticated, , signingInToCentral, signingInForTariffs]) => {
			if (authenticated && !signingInToCentral && !signingInForTariffs) {
				await router.replace("/");
				return;
			}
			syncStep();
		},
		{ immediate: true }
	);

	function finishSignIn() {
		if (reserveTariffSignIn && authStore.isAuthenticated) return router.replace("/rates?view=rates");
	}

	function syncStep() {
		if (authStore.pendingPhone) {
			currentStep = 1;
			currentTab = "confirmation";
			return;
		}

		if (currentTab === "confirmation") {
			currentTab = "auth";
		}

		currentStep = 0;
	}

	function openConfirmation() {
		currentStep = 1;
		currentTab = "confirmation";
	}

	function goBackToRegistration() {
		currentStep = 0;
		currentTab = "registration";
	}
</script>

<style scoped lang="scss">
	.background-cover {
		background: rgba(9, 9, 9, 0.9);
	}

	.auth-card {
		max-width: 450px;
	}
</style>

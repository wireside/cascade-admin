<template>
	<v-menu
		v-if="authStore.isAuthenticated"
		:offset="[5, 0]"
		class="profile-menu"
		location="bottom end"
	>
		<template v-slot:activator="{ props }">
			<v-btn
				v-bind="props"
				height="40"
				min-width="0"
				class="d-block profile-menu__dropdown bg-white bg-opacity-5 font-weight-regular"
				:variant="null"
				:ripple="null"
			>
				<div class="flex-grow-1 d-flex align-center text-white justify-start">
					<div class="d-flex align-center ga-2 mr-2 w-100 flex-grow-1">
						<span class="position-relative d-inline-flex flex-shrink-0" :title="connectionLabel">
							<v-avatar size="24">
								<v-img
									color="secondary"
									alt=""
									src="../../assets/images/profile-avatar.png"
								/>
							</v-avatar>
							<span
								v-if="connectionLabel"
								role="img"
								:aria-label="connectionLabel"
								class="profile-menu__connection-dot"
								:class="`bg-${connectionTone}`"
							/>
						</span>
						<span>{{ user?.userName }}</span>
					</div>
					<v-icon
						icon="down"
						size="16"
						class="opacity-50"
					/>
				</div>
			</v-btn>
		</template>

		<v-sheet
			class="profile-menu__content pa-2 d-flex flex-column"
			width="288"
			max-width="calc(100vw - 24px)"
		>
			<template v-for="(account, index) in accountsList" :key="account.userName">
				<v-divider v-if="index === 1" class="my-1" />
				<div v-if="index === 1" class="profile-menu__shift-title text-muted px-2 py-1">{{ $t('navigation.onShift') }}</div>
				<div
					class="profile-menu__account-list-item text-white rounded-md"
					:class="{ 'bg-white bg-opacity-5': index === 0 }"
				>
					<div class="flex-grow-1 d-flex justify-space-between align-center ga-2">
						<div class="d-flex align-center profile-menu__account-identity justify-start">
							<v-avatar
								color="secondary"
								size="32"
								class="flex-shrink-0"
							>
								<v-img
									alt=""
									src="../../assets/images/profile-avatar.png"
								/>
							</v-avatar>

							<div class="profile-menu__account-copy d-flex flex-column justify-space-between align-start">
								<div class="d-flex align-center ga-2 w-100">
									<span :class="{ 'font-weight-semibold': index === 0 }" :title="account.name" class="text-truncate">{{ account.name }}</span>
									<span v-if="index === 0 && connectionLabel" role="status" class="text-caption text-no-wrap flex-shrink-0">{{ connectionLabel }}</span>
								</div>
								<span class="profile-menu__phone">{{ account.phone }}</span>
							</div>
						</div>

						<v-icon v-if="index === 0" icon="check" color="primary" size="16" class="flex-shrink-0" />
						<span
							v-else-if="account.role"
							color="primary"
							class="profile-menu__role-badge text-primary bg-primary bg-opacity-12 d-inline-flex align-center flex-shrink-0 text-no-wrap"
						>
							{{ $t(account.role) }}
						</span>
					</div>
				</div>
			</template>
			<v-divider class="my-1" />

			<div class="profile-menu__actions d-flex flex-column">
				<v-btn
					class="profile-menu__menu-btn font-weight-regular w-100 px-2 rounded-md text-white justify-start text-none"
					color="white"
					height="32"
					variant="text"
					:ripple="false"
				>
					<div class="w-100 d-flex align-center ga-2">
						<v-icon
							icon="megaphone"
							size="16"
						/>
						<span>{{ $t('navigation.blog') }}</span>
					</div>
				</v-btn>

				<v-btn
					class="profile-menu__menu-btn font-weight-regular w-100 px-2 rounded-md text-white justify-start text-none"
					color="white"
					height="32"
					variant="text"
					:ripple="false"
				>
					<div class="w-100 d-flex align-center ga-2">
						<v-icon
							icon="book-bookmark"
							size="16"
						/>
						<span>{{ $t('navigation.knowledgeBase') }}</span>
					</div>
				</v-btn>

				<v-menu location="end" :offset="4">
					<template #activator="{ props }">
						<v-btn
							v-bind="props"
							class="profile-menu__menu-btn font-weight-regular w-100 px-2 rounded-md text-white justify-start opacity-100"
							color="white"
							height="32"
							variant="plain"
							:ripple="false"
						>
							<div class="w-100 d-flex align-center ga-2">
								<v-icon
									icon="mdi:mdi-translate"
									size="16"
								/>
								<span>{{ $t('common.language') }}</span>
								<div class="ml-auto d-flex align-center ga-1">
									<span class="opacity-50">{{ supportedLanguages.find(option => option.value === language)?.title }}</span>
									<v-icon icon="right" size="14" color="muted" />
								</div>
							</div>
						</v-btn>
					</template>
					<v-list density="compact">
						<v-list-item v-for="option in supportedLanguages" :key="option.value" :title="option.title"
							:active="language === option.value" @click="setLanguage(option.value)" />
					</v-list>
				</v-menu>

				<v-btn
					class="profile-menu__menu-btn font-weight-regular w-100 px-2 rounded-md text-white justify-start text-none"
					color="white"
					height="32"
					variant="text"
					:ripple="false"
				>
					<div class="w-100 d-flex align-center ga-2">
						<v-icon
							icon="gear"
							size="16"
						/>
						<span>{{ $t('navigation.settings') }}</span>
					</div>
				</v-btn>

				<v-divider class="my-1" />
				<v-btn
					class="profile-menu__menu-btn font-weight-regular profile-menu__logout bg-transparent w-100 px-2 rounded-md text-red justify-start bg-opacity-20"
					height="32"
					:variant="null"
					:ripple="false"
					@click="logout"
				>
					<div class="w-100 d-flex align-center ga-2">
						<v-icon
							icon="sign-out"
							size="16"
						/>
						<span>{{ $t('navigation.signOut') }}</span>
					</div>
				</v-btn>
			</div>
		</v-sheet>
	</v-menu>
</template>

<script setup>
	import { useRouter } from "vue-router";
	import { supportedLanguages, useLanguage } from "@/plugins/language";

	defineProps({ connectionLabel: String, connectionTone: String });

	const authStore = useAuthStore();
	const router = useRouter();
	const { language, setLanguage } = useLanguage();

	const user = $computed(() => authStore?.user);

	const accountsList = $computed(() => {
		if (!user) return [];
		return [
			{ name: user.userName, userName: user.userName, phone: user.phone },
			{
				name: "Алексей Топоров",
				userName: "alexeykillov",
				phone: "+7 (999) 999-67-67",
				role: "dashboard.cashier",
			},
		];
	});

	async function logout() {
		try {
			await authStore.logout();
		} finally {
			await router.replace("/auth");
		}
	}
</script>

<style lang="scss" scoped>
	.profile-menu {
		&__dropdown {
			padding: 7px 15px 9px 15px;

			&::v-deep(.v-btn__overlay) {
				opacity: 0 !important;
			}
		}

		&__content {
			border-radius: 16px;
			background: rgba(var(--v-theme-menu), 0.94);
			gap: 2px;
			backdrop-filter: blur(20px);
			box-shadow: 0 24px 48px -12px rgba(0, 0, 0, 0.6);
		}

		&__account-list-item {
			padding: 8px;
			line-height: 20px;
		}

		&__account-identity { gap: 10px; min-width: 0; }

		&__account-copy { min-width: 0; }

		&__connection-dot {
			position: absolute;
			inset: auto -1px -1px auto;
			width: 9px;
			height: 9px;
			border: 1px solid rgb(var(--v-theme-surface));
			border-radius: 50%;
		}

		&__actions { gap: 2px; }

		&__shift-title, &__phone {
			font-size: 12px;
			line-height: 16px;
		}

		&__phone { color: rgb(var(--v-theme-caption)); }

		&__role-badge {
			height: 20px;
			border-radius: 4px;
			font-size: 12px;
			padding: 2px 6px;
		}

		&__menu-btn {
			letter-spacing: 0;

			&:not(.profile-menu__logout):hover {
				background-color: rgba(var(--v-theme-white), 0.08) !important;
			}

			&::v-deep(.v-btn__content) {
				width: 100%;
			}

			&::v-deep(.v-btn__overlay) {
				opacity: 0 !important;
			}
		}

		&__logout {
			&::v-deep(.v-btn__overlay) {
				opacity: 0 !important;
			}

			&:hover,
			&:active {
				background-color: rgba(var(--v-theme-red), 20%) !important;
			}
		}

	}
</style>

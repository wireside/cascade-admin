<template>
	<v-main class="default-layout text-white bg-layout-page">
		<v-navigation-drawer
			v-model="navOpen"
			:temporary="isCompact"
			:permanent="!isCompact && navOpen"
			color="sidebar"
			width="256"
			class="default-layout__navigation border-0"
		>
			<nav-menu />
		</v-navigation-drawer>
		<div class="default-layout__content d-flex flex-column">
			<header class="default-layout__header bg-surface d-flex align-center ma-4 mb-0 ga-2 px-5">
				<v-btn
					:aria-expanded="navOpen"
					icon="sidebar"
					variant="text"
					color="white"
					size="28"
					:aria-label="t('navigation.toggle')"
					@click="navOpen = !navOpen"
				/>
				<div class="d-flex align-center ga-2 text-no-wrap overflow-hidden">
					<router-link
						:to="parentRoute || '/'"
						class="text-caption-color text-decoration-none py-1"
					>
						{{ branchName }}
					</router-link>
					<span class="text-muted">/</span>
					<span class="py-1 text-truncate">{{ pageTitle }}</span>
				</div>
				<span v-if="showClubContext && catalog.mode" role="status" class="d-inline-flex align-center ga-1 text-caption text-no-wrap">
					<span class="default-layout__connection-dot" :class="`bg-${modeColors[catalog.mode]}`" aria-hidden="true" />
					{{ t(`connection.${catalog.mode}`) }}
				</span>
				<v-spacer />
				<div v-if="showClubContext" ref="clubSelectorTarget" class="default-layout__club-selector" />
				<s-search-bar
					ref="headerSearch"
					v-model="searchQuery"
					:placeholder="t('common.searchClient')"
					class="default-layout__search"
					height="40"
					width="320"
				/>
				<div class="d-flex align-center ga-2 pl-3">
					<v-menu location="bottom end">
						<template #activator="{ props }">
							<v-btn
								v-bind="props"
								icon="bell"
								variant="text"
								color="white"
								size="28"
								:aria-label="t('navigation.notifications')"
							/>
						</template>
						<v-sheet
							class="pa-5"
							width="280"
						>
							<div class="font-weight-semibold mb-2">{{ t("navigation.notifications") }}</div>
							<div class="text-secondary">{{ t("navigation.noNotifications") }}</div>
						</v-sheet>
					</v-menu>
					<v-menu location="bottom end">
						<template #activator="{ props }">
							<v-btn v-bind="props" icon="gear" variant="text" color="white" size="28" :aria-label="t('navigation.settings')" />
						</template>
						<v-list class="pa-2">
							<v-list-item :title="t('navigation.darkTheme')" prepend-icon="check" />
						</v-list>
					</v-menu>
					<profile-menu />
				</div>
			</header>
			<div
				:class="{ 'default-layout__page--original': route.path !== '/devices' }"
				class="default-layout__page"
			>
				<router-view v-slot="{ Component }">
					<component :is="Component" />
				</router-view>
			</div>
		</div>
	</v-main>
</template>

<script setup>
	import { provide, useTemplateRef } from "vue";
	import { useI18n } from "vue-i18n";
	import { useDeviceCatalogStore } from "@/store/deviceCatalog";
	import { useDisplay } from "vuetify";

	const { lgAndUp } = useDisplay();
	const route = useRoute();
	const showClubContext = $computed(() => ["/devices", "/club-map"].includes(route.path));
	const catalog = useDeviceCatalogStore();
	const { t } = useI18n();
	const modeColors = { primary: "primary", fallback: "warning", offline: "error" };
	provide("clubSelectorTarget", useTemplateRef("clubSelectorTarget"));

	let navOpen = $ref(lgAndUp.value);

	let searchQuery = $ref("");
	const headerSearch = $ref(null);
	useEventListener("keydown", (event) => {
		if ((event.metaKey || event.ctrlKey) && event.code === "Slash") {
			event.preventDefault();
			headerSearch?.focus();
		}
	});
	const isCompact = $computed(() => !lgAndUp.value);
	const pageTitle = $computed(() => route.meta.titleKey ? t(route.meta.titleKey)
		: ({ "/": t("navigation.dashboard"), "/devices": t("navigation.devices"), "/club-map": t("navigation.clubMap") })[route.path] || route.meta.title);
	const branchName = $computed(() => route.meta.parentTitleKey ? t(route.meta.parentTitleKey) : route.meta.parentTitle || t("navigation.dashboard"));
	const parentRoute = $computed(() => route.meta.parentRoute);
	watch(
		() => route.path,
		() => {
			if (isCompact) navOpen = false;
		},
		{ immediate: true }
	);
	watch(
		() => isCompact,
		(compact) => {
			navOpen = !compact;
		}
	);
</script>

<style scoped lang="scss">
	.default-layout {
		height: 100dvh;
		overflow: hidden;
		&__content {
			height: 100%;
			min-height: 0;
			min-width: 0;
		}
		&__header {
			min-height: 68px;
			flex-shrink: 0;
			z-index: 10;
			border-radius: 14px;
		}
		&__connection-dot {
			width: 6px;
			height: 6px;
			border-radius: 50%;
			transform: translate(-1px, 1px);
		}
		.text-caption-color { color: rgb(var(--v-theme-caption)); }

		&__header :deep(.v-btn .v-icon) {
			font-size: 20px;
		}
		&__page {
			flex: 1 1 auto;
			min-width: 0;
			min-height: 0;
			overflow: auto;
			padding: 24px 16px 16px;
			overscroll-behavior: none;
		}
		&__page--original {
			padding: 20px;
			line-height: 100%;
			scrollbar-gutter: stable;
		}
		&__club-selector { width: min(220px, 30vw); min-width: 0; }
		&__club-selector:empty { display: none; }
		&__search {
			flex: 0 1 320px !important;
			min-width: 140px;
		}
		&__search :deep(.s-search-bar__field) {
			background: rgba(var(--v-theme-white), 0.06) !important;
			gap: 8px;
		}
		&__search :deep(input) {
			padding: 0;
			height: 20px;
		}
		&__search :deep(input::placeholder) {
			color: rgb(var(--v-theme-muted));
		}
		&__search :deep(.v-icon) {
			color: rgb(var(--v-theme-muted)) !important;
			opacity: 1 !important;
		}
		@media (max-width: 767px) {
			&__header {
				padding-inline: 12px !important;
				flex-wrap: wrap;
				padding-block: 12px;
			}
			&__search {
				order: 3;
				flex-basis: 100% !important;
				width: 100%;
			}
			&__search :deep(.s-search-bar) {
				width: 100% !important;
			}
			&__page:not(.default-layout__page--original) {
				padding: 16px 12px;
			}
		}
	}
	:global(html:has(.v-overlay.v-dialog.v-overlay--active)),
	:global(html:has(.v-overlay.v-dialog.v-overlay--active) body) {
		overflow: hidden !important;
		overscroll-behavior: none;
	}
</style>

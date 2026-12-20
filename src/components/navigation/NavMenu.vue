<template>
	<div class="pa-4 pr-0 bg-layout-page h-100">
		<nav class="nav-menu bg-surface h-100 d-flex flex-column" :aria-label="$t('navigation.mainNavigation')">
			<router-link to="/" class="nav-menu__brand d-flex align-center justify-center flex-shrink-0" :aria-label="$t('navigation.home')">
				<span class="nav-menu__wordmark"><img :src="cascadeLogo" width="102" alt="" /></span>
			</router-link>
			<div class="nav-menu__groups overflow-y-auto d-flex flex-column ga-2 pa-2">
				<div v-for="(section, index) in navigation" :key="section.title" class="d-flex flex-column ga-1 flex-shrink-0">
					<v-btn
						:aria-expanded="!collapsed[section.title]"
						:aria-controls="`nav-section-${index}`"
						:ripple="false"
						variant="text"
						height="32"
						block
						class="nav-menu__section px-4"
						@click="collapsed[section.title] = !collapsed[section.title]"
					>
						<span>{{ $t(section.title) }}</span>
						<v-icon :icon="collapsed[section.title] ? 'right' : 'down'" size="14" class="text-content-secondary" />
					</v-btn>
					<div v-show="!collapsed[section.title]" :id="`nav-section-${index}`" class="nav-menu__items d-flex flex-column">
						<template v-for="item in section.items" :key="item.label">
							<nav-sub-menu v-if="item.items" :label="$t(item.label)" :icon="item.icon" :items="item.items.map(child => ({ ...child, label: $t(child.label) }))" />
							<nav-link v-else :to="item.to" :label="$t(item.label)" :prepend-icon="item.icon" />
						</template>
					</div>
				</div>
			</div>
		</nav>
	</div>
</template>

<script setup>
	import cascadeLogo from "@/assets/images/cascade-logo.svg";
	import { navigation } from "@/composables/navigation";

	const collapsed = $ref({});
</script>

<style scoped lang="scss">
	.nav-menu {
		border-radius: 14px;
		overflow: hidden;

		&__brand { height: 48px; }

		&__wordmark {
			height: 20px;
			overflow: hidden;

			img { display: block; }
		}

		&__groups { min-height: 0; }

		&__section {
			color: rgb(var(--v-theme-caption)) !important;
			font-size: 14px;
			line-height: 20px;
			font-weight: 600;
			letter-spacing: 0.02em;
			text-transform: uppercase;

			:deep(.v-btn__content) {
				width: 100%;
				justify-content: space-between;
			}

			:deep(.v-btn__overlay), :deep(.v-btn__underlay) { display: none; }
		}

		&__items { gap: 2px; }
	}
</style>

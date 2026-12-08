export const navigation = [
	{
		title: "navigation.main",
		items: [
			{ label: "navigation.dashboard", icon: "four-leaf-clover", to: "/" },
			{ label: "navigation.devices", icon: "mdi:mdi-monitor", to: "/devices" },
			{ label: "navigation.clubMap", icon: "mdi:mdi-map-outline", to: "/club-map" },
			{ label: "navigation.bookings", icon: "calendar-blank" },
			{ label: "navigation.shop", icon: "shopping-bag-open" },
			{ label: "navigation.analytics", icon: "chart-bar" },
		],
	},
	{
		title: "navigation.clientManagement",
		items: [
			{ label: "clients.title", icon: "users-three", items: [{ label: "clients.title", to: "/clients" }, { label: "navigation.groups" }] },
			{ label: "rates.title", icon: "clock", to: "/rates" },
			{ label: "navigation.productsAndServices", icon: "shopping-cart" },
			{ label: "navigation.loyaltyProgram", icon: "heart" },
			{ label: "navigation.clientReviews", icon: "chats-teardrop" },
		],
	},
	{
		title: "navigation.branchSettings",
		items: [
			{
				label: "navigation.activity",
				icon: "clock-counter-clockwise",
				items: [{ label: "navigation.logs" }, { label: "navigation.payments", to: "/payments" }],
			},
			{
				label: "navigation.applications",
				icon: "four-leaf-clover",
				items: [
					{ label: "navigation.games", to: "/games" },
					{ label: "navigation.programs", to: "/apps" },
				],
			},
			{ label: "navigation.staff", icon: "identification-badge" },
			{ label: "navigation.settings", icon: "gear" },
		],
	},
];

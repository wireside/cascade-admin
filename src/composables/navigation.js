export const navigation = [
	{
		title: "Основные",
		items: [
			{ label: "Дашборд", icon: "four-leaf-clover", to: "/" },
			{ label: "Устройства", icon: "mdi:mdi-monitor", to: "/devices" },
			{ label: "Карта клуба", icon: "mdi:mdi-map-outline", to: "/club-map" },
			{ label: "Бронирования", icon: "calendar-blank" },
			{ label: "Магазин", icon: "shopping-bag-open" },
			{ label: "Аналитика", icon: "chart-bar" },
		],
	},
	{
		title: "Клиенты и продажи",
		items: [
			{ label: "Клиенты", icon: "users-three", items: [{ label: "Клиенты", to: "/clients" }, { label: "Группы" }] },
			{ label: "Тарифы", icon: "clock", to: "/rates" },
			{ label: "Товары и услуги", icon: "shopping-cart" },
			{ label: "Система лояльности", icon: "heart" },
			{ label: "Отзывы клиентов", icon: "chats-teardrop" },
		],
	},
	{
		title: "Филиал",
		items: [
			{
				label: "Детализация",
				icon: "clock-counter-clockwise",
				items: [{ label: "Логи" }, { label: "Платежи", to: "/payments" }],
			},
			{
				label: "Приложения",
				icon: "four-leaf-clover",
				items: [
					{ label: "Игры", to: "/games" },
					{ label: "Программы", to: "/apps" },
				],
			},
			{ label: "Сотрудники", icon: "identification-badge" },
			{ label: "Настройки", icon: "gear" },
		],
	},
];

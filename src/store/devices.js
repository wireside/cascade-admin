import { defineStore } from "pinia";

export const UNGROUPED_ID = "ungrouped";
export const groupColors = [
	"Синий", "Голубой", "Бирюзовый", "Зелёный", "Лаймовый", "Жёлтый",
	"Оранжевый", "Красный", "Розовый", "Пурпурный", "Фиолетовый", "Серый",
].map((label, index) => ({ label, tone: `group-${String(index + 1).padStart(2, "0")}` }));

export const deviceGroupTitle = (group) => group.title || `Bootcamp №${group.id}`;

export const DEVICE_TYPE = Object.freeze({
	COMPUTER: "computer",
	CONSOLE: "console",
});

function createMockDevice(id, overrides = {}) {
	const type = overrides.type || DEVICE_TYPE.COMPUTER;

	return {
		id: String(id),
		type,
		name: type === DEVICE_TYPE.CONSOLE ? `Консоль ${id}` : `Компьютер ${id}`,
		status: { label: "Включен", tone: "primary" },
		booking: { label: "Без брони", tone: "secondary" },
		client: "",
		tariff: "",
		start: "",
		end: "",
		app: type === DEVICE_TYPE.CONSOLE ? "PlayStation 5" : "Cascade [v.1.5.2]",
		...(type === DEVICE_TYPE.COMPUTER && {
			processor: "AMD Ryzen 5 7500F 6-Core",
			memory: "32 ГБ",
			gpu: "NVIDIA GeForce RTX 5060 Ti",
			disks: [
				{ name: "C:", capacityGb: 80, freeGb: 8.1 },
				{ name: "D:", capacityGb: 30, freeGb: 1.3 },
			],
			network: { ip: `192.168.155.${id}`, mac: "D8:43:AE:C3:65:C9" },
		}),
		...overrides,
	};
}

function createComputerRange(from, to, overridesById = {}) {
	return Array.from({ length: to - from + 1 }, (_, index) => {
		const id = from + index;
		return createMockDevice(id, overridesById[id]);
	});
}

const MOCK_BOOTCAMPS = [
	{
		id: "1",
		tone: "blue",
		color: "group-01",
		devices: createComputerRange(1, 16, {
			4: {
				booking: { label: "Есть бронь", tone: "blue" },
				nextBookingTime: "19:16",
			},
		}),
	},
	{
		id: "2",
		tone: "purple",
		color: "group-07",
		devices: createComputerRange(17, 21, {
			17: {
				status: { label: "В игре", tone: "primary" },
				client: "Александр Волков",
				tariff: "BOOTCAMP · 3 часа",
				start: "15:30",
				end: "18:30",
				app: "Counter-Strike 2",
			},
			18: {
				booking: { label: "Есть бронь", tone: "blue" },
				nextBookingTime: "19:00",
			},
			19: {
				status: { label: "В игре", tone: "primary" },
				booking: { label: "Есть бронь", tone: "blue" },
				nextBookingTime: "20:30",
				client: "m1rage",
				tariff: "Вечерний · 5 часов",
				start: "14:00",
				end: "19:00",
				app: "Dota 2",
			},
			20: {
				status: { label: "В игре", tone: "primary" },
				client: "Мария Соколова",
				tariff: "Почасовой",
				start: "17:15",
				end: "18:15",
				app: "VALORANT",
			},
			21: {
				status: { label: "Выключен", tone: "secondary" },
				booking: { label: "Есть бронь", tone: "blue" },
				nextBookingTime: "21:00",
				app: "",
			},
		}),
	},
	{
		id: "3",
		tone: "green",
		color: "group-09",
		devices: createComputerRange(22, 26, {
			22: {
				booking: { label: "Есть бронь", tone: "green" },
				nextBookingTime: "18:20",
			},
		}),
	},
	{
		id: "4",
		tone: "deep-purple",
		color: "group-11",
		devices: [
			createMockDevice(27, {
				type: DEVICE_TYPE.CONSOLE,
				status: { label: "Включена", tone: "primary" },
			}),
		],
	},
];

function cloneDevice(device) {
	return {
		...device,
		status: device.status && typeof device.status === "object" ? { ...device.status } : device.status,
		booking: device.booking && typeof device.booking === "object" ? { ...device.booking } : device.booking,
	};
}

function cloneMockBootcamps() {
	return MOCK_BOOTCAMPS.map((bootcamp) => ({
		...bootcamp,
		devices: bootcamp.devices.map(cloneDevice),
	}));
}

function normalizeId(id, entityName) {
	const normalizedId = String(id ?? "").trim();

	if (!normalizedId) {
		throw new TypeError(`${entityName} должен иметь id`);
	}

	return normalizedId;
}

export const useDevicesStore = defineStore("devices", {
	state: () => ({
		bootcamps: cloneMockBootcamps(),
	}),
	getters: {
		devices: (state) => state.bootcamps.flatMap((bootcamp) => bootcamp.devices),
		getBootcampById: (state) => (bootcampId) => state.bootcamps.find((bootcamp) => bootcamp.id === String(bootcampId)),
		getDevicesByBootcampId() {
			return (bootcampId) => this.getBootcampById(bootcampId)?.devices ?? [];
		},
		getDeviceById: (state) => (deviceId) =>
			state.bootcamps.flatMap((bootcamp) => bootcamp.devices).find((device) => device.id === String(deviceId)),
	},
	actions: {
		validateGroupTitle(title, excludedId) {
			const normalized = title.trim();
			if (!normalized) return "Введите название группы";
			if (normalized.length > 32) return "Максимум 32 символа";
			const duplicate = this.bootcamps.some((group) =>
				group.id !== excludedId && deviceGroupTitle(group).toLowerCase() === normalized.toLowerCase()
			);
			return duplicate || normalized.toLowerCase() === "без группы" ? "Такая группа уже есть" : "";
		},
		renameGroup(id, title) {
			const group = this.getBootcampById(id);
			if (group && id !== UNGROUPED_ID && !this.validateGroupTitle(title, id)) group.title = title.trim();
		},
		setGroupColor(id, tone) {
			const group = this.getBootcampById(id);
			if (group && id !== UNGROUPED_ID && groupColors.some((color) => color.tone === tone)) group.color = tone;
		},
		createGroup(title) {
			if (this.validateGroupTitle(title)) return;
			this.bootcamps.push({ id: crypto.randomUUID(), title: title.trim(), color: "group-01", devices: [] });
		},
		getUngrouped() {
			let group = this.getBootcampById(UNGROUPED_ID);
			if (!group) {
				group = { id: UNGROUPED_ID, title: "Без группы", color: "group-12", devices: [] };
				this.bootcamps.push(group);
				group = this.getBootcampById(UNGROUPED_ID);
			}
			return group;
		},
		moveDevices(ids, targetId) {
			const target = targetId === UNGROUPED_ID ? this.getUngrouped() : this.getBootcampById(targetId);
			if (!target) return;
			for (const group of this.bootcamps) {
				if (group.id === targetId) continue;
				const moving = group.devices.filter((device) => ids.includes(device.id));
				group.devices = group.devices.filter((device) => !ids.includes(device.id));
				target.devices.push(...moving);
			}
		},
		removeGroup(id) {
			const index = this.bootcamps.findIndex((group) => group.id === id);
			if (index < 0 || id === UNGROUPED_ID) return null;
			const [group] = this.bootcamps.splice(index, 1);
			if (group.devices.length) this.getUngrouped().devices.push(...group.devices);
			return { group, index };
		},
		restoreGroup({ group, index }) {
			if (this.getBootcampById(group.id)) return;
			const ungrouped = this.getBootcampById(UNGROUPED_ID);
			const devices = group.devices
				.map(({ id }) => ungrouped?.devices.find((device) => device.id === id))
				.filter(Boolean);
			if (ungrouped) {
				ungrouped.devices = ungrouped.devices.filter((device) => !devices.includes(device));
				if (!ungrouped.devices.length) this.bootcamps.splice(this.bootcamps.indexOf(ungrouped), 1);
			}
			this.bootcamps.splice(index, 0, { ...group, devices });
		},
		createDevice(groupId, name, type) {
			const target = groupId === UNGROUPED_ID ? this.getUngrouped() : this.getBootcampById(groupId);
			if (!target || !name.trim()) return;
			this.addDevice(target.id, { id: crypto.randomUUID(), name: name.trim(), type });
		},
		addDevice(bootcampId, payload) {
			const bootcamp = this.getBootcampById(bootcampId);

			if (!bootcamp) {
				throw new Error(`Буткемп с id "${bootcampId}" не найден`);
			}

			const device = cloneDevice({
				...payload,
				id: normalizeId(payload?.id, "Устройство"),
			});

			if (this.getDeviceById(device.id)) {
				throw new Error(`Устройство с id "${device.id}" уже существует`);
			}

			bootcamp.devices.push(device);
			return device;
		},
		updateDevice(deviceId, changes) {
			const bootcamp = this.bootcamps.find(({ devices }) => devices.some((device) => device.id === String(deviceId)));
			const index = bootcamp?.devices.findIndex((device) => device.id === String(deviceId)) ?? -1;

			if (index === -1) {
				throw new Error(`Устройство с id "${deviceId}" не найдено`);
			}

			const currentDevice = bootcamp.devices[index];
			const updatedDevice = cloneDevice({
				...currentDevice,
				...changes,
				id: currentDevice.id,
			});

			bootcamp.devices[index] = updatedDevice;
			return updatedDevice;
		},
		removeDevice(deviceId) {
			const bootcamp = this.bootcamps.find(({ devices }) => devices.some((device) => device.id === String(deviceId)));
			const index = bootcamp?.devices.findIndex((device) => device.id === String(deviceId)) ?? -1;

			if (index === -1) {
				return false;
			}

			bootcamp.devices.splice(index, 1);
			return true;
		},
	},
});

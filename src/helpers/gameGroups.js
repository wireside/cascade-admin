export const defaultGameGroup = "other";

export function groupGames(items, definitions, defaultName) {
	return groupSoftware(items, definitions, defaultName, "games", item => item.imageUrl || item.logoUrl);
}

export function groupPrograms(items, definitions, defaultName) {
	return groupSoftware(items, definitions, defaultName, "apps", item => item.logoUrl || item.imageUrl);
}

function groupSoftware(items, definitions, defaultName, key, getImage) {
	const ungrouped = { id: defaultGameGroup, name: defaultName, category: 3, isDefault: true, [key]: [] };
	const groups = new Map(definitions.map(group => [group.id, { ...group, [key]: [] }]));
	for (const item of items) {
		const software = { ...item, img: getImage(item) };
		const targets = (item.groupIds ?? []).map(id => groups.get(id)).filter(Boolean);
		if (!targets.length) ungrouped[key].push(software);
		else for (const group of targets) group[key].push(software);
	}
	return [ungrouped, ...groups.values()];
}

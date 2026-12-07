export const defaultGameGroup = "other";

export function groupGames(items, definitions, defaultName) {
	const ungrouped = { id: defaultGameGroup, name: defaultName, isDefault: true, games: [] };
	const groups = new Map(definitions.map(group => [group.id, { ...group, games: [] }]));
	for (const item of items) {
		const game = { ...item, img: item.imageUrl || item.logoUrl };
		const targets = (item.groupIds ?? []).map(id => groups.get(id)).filter(Boolean);
		if (!targets.length) ungrouped.games.push(game);
		else for (const group of targets) group.games.push(game);
	}
	return [ungrouped, ...groups.values()];
}

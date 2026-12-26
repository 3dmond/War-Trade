// Pure helper for the country multi-select toggle. Returns the next list of
// selected country ids and whether the 12-country limit was hit.
export function applyCountryToggle(current, id, homeId, limit = 12) {
  const list = Array.isArray(current) ? current : [];
  if (list.includes(id)) {
    const next = list.filter((x) => x !== id);
    if (next.length === 0) {
      if (homeId && homeId !== id) return { next: [homeId], limitReached: false };
      return { next: list, limitReached: false };
    }
    const withoutHome = next.filter((x) => x !== homeId);
    const ordered = next.includes(homeId) ? [...withoutHome, homeId] : withoutHome;
    return { next: ordered, limitReached: false };
  }
  if (list.length >= limit) {
    return { next: list, limitReached: true };
  }
  const added = [...list, id];
  const withoutHome = added.filter((x) => x !== homeId);
  const ordered = added.includes(homeId) ? [...withoutHome, homeId] : withoutHome;
  return { next: ordered, limitReached: false };
}

// Put already-selected countries at the top of the list so they are easy to
// spot and uncheck, while preserving the relative order of each group.
export function sortCountriesSelectedFirst(options, selectedIds) {
  const list = Array.isArray(options) ? options : [];
  const selected = new Set(Array.isArray(selectedIds) ? selectedIds : []);
  if (selected.size === 0) return list;
  const checked = [];
  const unchecked = [];
  list.forEach((c) => {
    if (selected.has(c.id)) checked.push(c);
    else unchecked.push(c);
  });
  return [...checked, ...unchecked];
}

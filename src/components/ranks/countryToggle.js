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

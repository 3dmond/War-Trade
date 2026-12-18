// Remembers the current page route for this browser tab, so a page reload
// returns to the same tab, section and company.
const KEY = 'warera_route';

export function readRoute() {
  try {
    const raw = sessionStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) || {}) : {};
  } catch {
    return {};
  }
}

export function saveRoute(patch) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ ...readRoute(), ...patch }));
  } catch {}
}

export function clearRouteFields(fields) {
  try {
    const next = { ...readRoute() };
    fields.forEach((field) => {
      delete next[field];
    });
    sessionStorage.setItem(KEY, JSON.stringify(next));
  } catch {}
}

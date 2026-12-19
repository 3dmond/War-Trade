// Single source of truth for whether the user is currently in the Ranks tab.
// Replaces the previous window.__wareraInRanks global.
let inRanks = false;

export function isInRanks() {
  return inRanks;
}

export function setInRanks(value) {
  inRanks = !!value;
}

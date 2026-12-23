// The rules of the fridge and the freezer: how long food keeps. No page code here.

// Suggested times, and each one can be changed. Fridge: days, for safety. Freezer: months, for taste.
export const KINDS = [
  { id: 'cooked', name: 'אוכל מבושל', fridge: 3, freezer: 3 },
  { id: 'chicken', name: 'עוף', fridge: 2, freezer: 6 },
  { id: 'ground', name: 'בשר טחון', fridge: 2, freezer: 3 },
  { id: 'fish', name: 'דג', fridge: 2, freezer: 3 },
  { id: 'beef', name: 'נתח בקר', fridge: 3, freezer: 6 },
  { id: 'other', name: 'אחר', fridge: 3, freezer: 3 },
];

export const STATES = [
  { id: 'cooked', name: 'בישלתי' },
  { id: 'thawed', name: 'הפשרתי' },
  { id: 'frozen', name: 'הקפאתי' },
];

export const isFrozen = (item) => item.state === 'frozen';

export function suggestedKeep(state, kindId) {
  const kind = KINDS.find(({ id }) => id === kindId);
  return state === 'frozen' ? kind.freezer : kind.fridge;
}

export function goodUntil(item) {
  const date = new Date(item.since);
  if (!isFrozen(item)) return new Date(date.getTime() + item.keep * 86400000);
  const day = date.getDate();
  date.setMonth(date.getMonth() + item.keep);
  // 30 November and three months is the end of February, not the beginning of March
  if (date.getDate() !== day) date.setDate(0);
  return date;
}

const SOON_HOURS = { fridge: 24, freezer: 14 * 24 };

export function freshness(item, now = new Date()) {
  const hours = (goodUntil(item) - now) / 3600000;
  if (hours <= 0) return 'over';
  return hours <= (isFrozen(item) ? SOON_HOURS.freezer : SOON_HOURS.fridge) ? 'soon' : 'good';
}

// The most urgent first
export const shelf = (items, states) => items.filter((item) => states.includes(item.state)).sort((a, b) => goodUntil(a) - goodUntil(b));

export const urgentItems = (items, now = new Date()) =>
  shelf(items, ['cooked', 'thawed']).filter((item) => freshness(item, now) !== 'good');

// Moves an item to another state, and its time starts again
export function moveTo(item, state, now = new Date()) {
  Object.assign(item, { state, since: now.toISOString(), keep: suggestedKeep(state, item.kind) });
}

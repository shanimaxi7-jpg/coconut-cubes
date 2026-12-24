// When the groceries at home stop being good, about. Fixed rules, and no page code here.
// The times are the shorter ones of published storage guides: foodsafety.gov (Cold Food Storage Chart), the shelf life
// guide of Second Harvest, Ohio State HYG-5403, Virginia Tech FST-234 and the University of Nebraska (thawed meat).
// Everything is an estimate. A date that is printed on a closed package wins.
//
// kitchen.marks: what is known about one grocery, by its name: { opened, moved, best }.
// opened: when it was opened or cut, or null when it was said that it is closed. Without it, it is worked out from what
// was eaten. moved: { from, time } of the last move. best: the date on the package. A new purchase clears all three.
import { groupOf, placeOf, productNamed } from './groceries.js';
import { KINDS } from './kitchen.js';

const DAY = 86400000;
const MEAT = 'בשר ודגים';
const FRESH = 'ירקות ופירות';

// Days in the fridge and in the cupboard, days after it was opened, and days after it was cut.
// isPacked: while it is closed, only the date on the package knows. The first line that fits is the one.
const TIMES = [
  [/^תפוחי אדמה/, { cupboard: 30, fridge: 30, cut: 2 }],
  [/^(בצל ירוק|פטרוזיליה|כוסברה|שמיר|נענע|בזיליקום)/, { fridge: 6 }],
  [/^בצל/, { cupboard: 30, fridge: 30, cut: 3 }],
  [/^שום/, { cupboard: 60, fridge: 60 }],
  [/^בטט/, { cupboard: 14, fridge: 14, cut: 3 }],
  [/^עגבניות מרוסקות/, { opened: 5, isPacked: true }],
  [/^עגבני(ו|י|ה)/, { fridge: 5, cupboard: 3, cut: 3 }],
  [/^(מלפפון חמוץ|מלפפונים חמוצים)/, { opened: 30, isPacked: true }],
  [/^מלפפו/, { fridge: 5, cupboard: 2, cut: 3 }],
  [/^(גמב|פלפל (אדום|ירוק|צהוב|כתום))/, { fridge: 5, cupboard: 3, cut: 3 }],
  [/^גזר/, { fridge: 14, cut: 3 }],
  [/^(קישוא|חציל)/, { fridge: 4, cut: 3 }],
  [/^אבוקדו/, { cupboard: 4, fridge: 4, cut: 2 }],
  [/^(לימון|לימונים|תפוז|תפוזים|קלמנטינ|אשכולי)/, { fridge: 14, cupboard: 10, cut: 3 }],
  [/^תפוח/, { fridge: 21, cupboard: 14, cut: 3 }],
  [/^בננ/, { cupboard: 3, fridge: 3 }],
  [/^מנגו/, { cupboard: 4, fridge: 5, cut: 3 }],
  [/^חסה/, { fridge: 5 }],
  [/^כרוב(?!ית)/, { fridge: 7 }],
  [/^(ברוקולי|כרובית|תרד)/, { fridge: 3 }],
  [/^פטריות/, { fridge: 3 }],
  [/^תות/, { fridge: 2 }],
  [/^אוכמניות/, { fridge: 3 }],
  [/^ביצ/, { fridge: 21 }],
  [/^(פסטרמה|נקניק(?!י))/, { opened: 3, isPacked: true, isSafety: true }],
  [/^טופו/, { opened: 3, isPacked: true, isSafety: true }],
  [/^טונה/, { opened: 3, isPacked: true, isSafety: true }],
  [/^(חומוס מוכן|ממרח חומוס)/, { opened: 7, isPacked: true, isSafety: true }],
  [/^(משקה|חלב|יוגורט|מעדן|גבינה|קוטג|שמנת)/, { opened: 7, isPacked: true, isSafety: true }],
  [/^(מי קוקוס|מיץ)/, { opened: 3, isPacked: true }],
  [/^(לחם|פית|לחמני|חלה|באגט)/, { opened: 5, isPacked: true }],
  [/^מיונז/, { opened: 60, isPacked: true }],
];
const OTHER_FRESH = { fridge: 5, cupboard: 3, cut: 3 };
// Months in the freezer, for the taste
const FREEZER = 3;
// Days in the fridge after thawing, for food that is not meat
const THAWED = 3;

// Which kind of meat or fish a name speaks about, or null
export function kindOf(name) {
  if (/טחון|טחונה|קבב|המבורגר/.test(name)) return 'ground';
  if (/עוף|פרגי|שניצל|כרעיים|כנפיים|הודו/.test(name)) return 'chicken';
  if (/(^|\s)דג(ים)?(\s|$)|סלמון/.test(name)) return 'fish';
  return /בקר|אנטריקוט|סטייק|סינטה/.test(name) ? 'beef' : null;
}

// Hard eggs keep longer than other cooked food, and half a fruit has its own time. null for everything else.
export function keepOfBox(name) {
  if (/^(\S+ )?ביצ(ה|ים) קש(ה|ות)$/.test(name)) return 7;
  const cut = name.match(/^(?:חצי|רבע|חתיכת) (.+)$/)?.[1];
  return (cut && TIMES.find(([words]) => words.test(cut))?.[1].cut) || null;
}

const timesOf = (shop, name) => TIMES.find(([words]) => words.test(name))?.[1] ?? (groupOf(shop, name) === FRESH ? OTHER_FRESH : null);

// ---- Opened or cut ----

// Between these parts of a piece, something is really left of it
const LEFT_OF_PIECE = [0.3, 0.8];

// When the package or the piece that is in use now was started, or null. Every use takes from one after the other.
function startedAt(row, size, isPiece) {
  if (row.grams === null || !size) return null;
  const uses = row.uses.filter(({ time }) => time !== '9999').sort((a, b) => a.time.localeCompare(b.time));
  // A purchase that is not made of whole packages is one package, and a corrected amount can be the rest of one
  const rest = row.grams % size;
  const isWhole = rest < size * 0.05 || rest > size * 0.95;
  const full = isWhole || row.from === 'fixed' ? size : row.grams;
  let open = isWhole || row.from !== 'fixed' ? 0 : rest;
  let started = open ? row.since : null;
  for (const { time, grams } of uses) {
    let left = grams;
    while (left > 0) {
      if (open < 1) { open = full; started = time; }
      const taken = Math.min(open, left);
      open -= taken;
      left -= taken;
    }
  }
  const part = open / full;
  const isLeft = isPiece ? part >= LEFT_OF_PIECE[0] && part <= LEFT_OF_PIECE[1] : part > 0.03;
  return isLeft ? started : null;
}

// ---- Until when ----

const after = (time, days) => new Date(new Date(time).getTime() + days * DAY);
const SOON = 48;

// row: from stockAt. Returns null when it keeps for long, or:
// { until, state, why, days, isSafety, canStart, started, hasDate, best }. until is null when only the package knows.
// why: 'cut' | 'opened' | 'thawed' | 'frozen' | 'printed' | 'bought' | 'closed'. canStart: 'cut' or 'opened', what one tap can say.
export function keepingOf(shop, kitchen, row, now = new Date()) {
  const { name } = row;
  const { opened, moved, best } = kitchen.marks?.[name] ?? {};
  const place = placeOf(shop, kitchen, name);
  const times = timesOf(shop, name);
  const kind = groupOf(shop, name) === MEAT && !times?.isPacked ? KINDS.find(({ id }) => id === (kindOf(name) ?? 'other')) : null;
  const since = moved?.time > row.since ? moved.time : row.since;
  const answer = (until, why, more = {}) => {
    const hours = until ? (until - now) / 3600000 : Infinity;
    return { until, hours, why, state: hours <= 0 ? 'over' : hours <= SOON ? 'soon' : 'good', isSafety: false, canStart: null, started: null, hasDate: false, best: best ?? null, ...more };
  };

  if (place === 'freezer') {
    const until = new Date(since);
    until.setMonth(until.getMonth() + (kind?.freezer ?? FREEZER));
    return answer(until, 'frozen');
  }
  const printed = best ? new Date(`${best}T23:59:59`) : null;
  if (moved?.from === 'freezer' && moved.time > row.since) return answer(after(moved.time, kind?.fridge ?? THAWED), 'thawed', { isSafety: true });
  if (kind) return answer(printed ?? after(row.since, kind.fridge), printed ? 'printed' : 'bought', { isSafety: true, hasDate: true });
  if (!times) return null;

  const { isPacked = false, isSafety = false } = times;
  const canStart = times.cut ? 'cut' : times.opened ? 'opened' : null;
  const product = productNamed(shop, name);
  // Several pieces are left when one of them was cut, so the time of the cut one passes and the others stay
  const found = opened === undefined ? canStart && startedAt(row, isPacked ? product?.pack ?? product?.piece : product?.piece, !isPacked) : opened;
  const started = found && (isPacked || opened || now - new Date(found) < (times.cut + 1) * DAY) ? found : null;
  const more = { canStart, started, isSafety: isSafety && Boolean(started), hasDate: isPacked };
  if (started) {
    const until = after(started, times[canStart]);
    return printed && printed < until ? answer(printed, 'printed', more) : answer(until, canStart, more);
  }
  if (isPacked) return answer(printed, printed ? 'printed' : 'closed', more);
  const days = times[place] ?? times.fridge;
  return days ? answer(after(row.fresh ?? row.since, days), 'bought', more) : null;
}

// The groceries that end soon or have ended, the first to end first: rows of { name, keep }
export const endingGroceries = (shop, kitchen, rows, now = new Date()) => rows.filter(({ isBox }) => !isBox)
  .map((row) => ({ name: row.name, keep: keepingOf(shop, kitchen, row, now) }))
  .filter(({ keep }) => keep && keep.why !== 'frozen' && keep.state !== 'good')
  .sort((a, b) => a.keep.until - b.keep.until);

// Food that is not safe any more, by the estimate, is not offered in a meal
export const isUnsafe = ({ keep }) => keep.isSafety && keep.state === 'over';

export function setMark(kitchen, name, mark) {
  kitchen.marks = { ...kitchen.marks, [name]: { ...kitchen.marks?.[name], ...mark } };
}

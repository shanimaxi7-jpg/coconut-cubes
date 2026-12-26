// How much there is at home, about. No page code here.
// What was bought goes in, in grams. What was cooked or eaten since then goes out. Nothing is taken off by
// hand: it is counted again every time from the log, so correcting or deleting a meal corrects the stock too.
//
// kitchen.home: rows of { name, grams, since, from }. Nothing enters by itself: from is 'list' for a tick in the
// shopping list, 'hand' for what was written, 'fixed' for a corrected amount, 'before' for the first version. grams is how much there was at that time, and null means
// that it is not measured, such as salt: it stays until it is marked as finished.
// kitchen.cooked: rows of { id, name, time, uses }, what went into each dish that was put in the fridge.
// uses: rows of { name, grams }, by the weight that is bought: raw meat, dry rice.
import { DRINK, addDays, eatenEntries } from './calc.js';
import { ADDED, readNumber, stem } from './amounts.js';
import { buyAgain, forgetMarks, groupOf, ingredientName, placeOf, productIn, productNamed } from './groceries.js';

// ---- Amounts in words ----

const WEIGHTS = { גרם: 1, גר: 1, 'ג׳': 1, "ג'": 1, 'מ"ל': 1, 'מ״ל': 1, קילו: 1000, קילוגרם: 1000, 'ק"ג': 1000, 'ק״ג': 1000, ליטר: 1000 };
const MEASURES = { כף: 15, כפית: 5, כוס: 200, פרוסה: 35 };
const PACKS = ['קופסה', 'קופסא', 'חבילה', 'שימור', 'כיכר', 'גביע', 'שקית', 'קרטון'].map(stem);
const MEASURE_STEMS = new Map(Object.entries({ ...MEASURES, כפות: 15 }).map(([word, grams]) => [stem(word), grams]));
MEASURE_STEMS.set(stem('כפיות'), 5);
const PORTION = 100;

// "A pita of 99 calories" is one pita
const clean = (text) => text.replace(/\d+\s*(קלוריות|קל['׳]?(?=\s|$)|קק["״]ל)/g, ' ').replace(/(\d)([א-ת])/g, '$1 $2').replace(/(^|[\s(])כ-?(?=\d)/g, '$1').replace(/[(),]/g, ' ').split(/\s+/).filter(Boolean);

// An amount in grams, or null when nothing says how much. A weight that was written wins over a number of spoons.
export function gramsIn(text, product) {
  const words = clean(text);
  const numbers = words.map(readNumber);
  for (const [index, word] of words.entries()) {
    const grams = WEIGHTS[word];
    if (!grams) continue;
    const half = ADDED[words[index + 1]] ?? 0;
    if (numbers[index - 1] !== null && numbers[index - 1] !== undefined) return (numbers[index - 1] + half) * grams;
    if (grams === 1000) return (1 + half) * grams;
  }
  const at = numbers.findIndex((number) => number !== null);
  const measure = words.map(stem).map((word) => MEASURE_STEMS.get(word)).find(Boolean);
  const pack = words.some((word) => PACKS.includes(stem(word))) && (product?.pack ?? product?.piece);
  if (at < 0 && !measure && !pack) return null;
  const added = words.reduce((sum, word) => sum + (ADDED[word] ?? 0), 0);
  return ((at < 0 ? 1 : numbers[at]) + added) * (measure ?? (pack || (product?.piece ?? product?.each ?? PORTION)));
}

// Fruit and vegetables that are bought and eaten by the piece. In the shop they are weighed with the peel and
// the pit (product.whole), and in a meal without them (product.piece), so pieces are what can be compared.
export const shopGrams = (product, grams) => (product?.whole ? Math.max(1, Math.round(grams / product.whole)) * product.piece : grams);

// "A whole avocado, 5 spoons" is one avocado, whatever the spoons say. null when no pieces are named.
function piecesIn(product, name, amount) {
  if (!product?.whole || gramsWritten(`${amount} ${name}`)) return null;
  const isPart = clean(amount).some((word) => MEASURE_STEMS.has(stem(word)));
  for (const words of [clean(name), isPart ? [] : clean(amount)]) {
    const count = words.map(readNumber).find((value) => value !== null);
    if (count !== undefined) return count + words.reduce((sum, word) => sum + (ADDED[word] ?? 0), 0);
    if (words.some((word) => /^(שלם|שלמה|שלמים|שלמות)$/.test(word))) return 1;
  }
  return null;
}

// ---- What a food was made of ----

// Cooked rice weighs about three times the dry one, and meat loses weight in the pan
const COOKED = /מבושל|מבושלים|מבושלת|מבושלות|צלוי|צלויה|מטוגן|אפוי/;
const DRY = ['אורז', 'אטריות אורז', 'קוסקוס מלא', 'קינואה', 'עדשים ירוקות', 'עדשים כתומות'];
const MEAT = 'בשר ודגים';
const asBought = (shop, name, grams, text) => {
  if (!COOKED.test(text)) return grams;
  if (DRY.includes(name)) return grams * 0.35;
  return groupOf(shop, name) === MEAT ? grams * 1.35 : grams;
};

const rounded = (uses) => uses.map(({ name, grams }) => ({ name, grams: Math.round(grams) })).filter(({ grams }) => grams > 0);

// Like the units of the shopping list
export function usesOfMeal(shop, meal, times = 1) {
  return meal.ingredients.filter(({ box }) => !box).map(({ item, amount, unit }) => {
    const { name } = ingredientName(shop, item);
    const product = productNamed(shop, name);
    const unitGrams = unit === 'גרם' || unit === 'מ"ל' ? 1 : MEASURES[unit] ?? product?.piece;
    return { name, grams: Number(amount) * (unitGrams ?? 0) * times };
  }).filter(({ grams }) => grams > 0);
}

// "2 eggs, a kilo of chicken breast, half a lemon"
export function usesOfRecipe(shop, text) {
  return rounded(text.split(/[,\n;+]|\.(?!\d)/).map((part) => {
    const product = productIn(shop, part);
    return product && { name: product.name, grams: asBought(shop, product.name, gramsIn(part, product) ?? product.piece ?? PORTION, part) };
  }).filter(Boolean));
}

export const gramsWritten = (text) => clean(text).some((word) => WEIGHTS[word]);
const beginsWith = (name, start) => name === start || name.startsWith(`${start} `);

// When the assistant did not say what a food was made of: a product, a meal of the bank, or a familiar dish
export function usesOfFood(shop, meals, { name, amount = '', calories = null }) {
  if (calories === 0) return [];
  const plain = clean(name).filter((word) => readNumber(word) === null).join(' ');
  const meal = meals.find((other) => other.name === name);
  if (meal) return usesOfMeal(shop, meal, calories > 0 ? calories / meal.calories : 1);
  const product = productIn(shop, plain, true);
  // What was eaten was cooked, also when it does not say so
  const text = `${amount} ${name}${DRY.includes(product?.name) && !/יבש/.test(`${amount} ${name}`) ? ' מבושל' : ''}`;
  const pieces = piecesIn(product, name, amount);
  if (pieces) return rounded([{ name: product.name, grams: pieces * product.piece }]);
  if (product) return rounded([{ name: product.name, grams: asBought(shop, product.name, gramsIn(amount, product) ?? gramsIn(name, product) ?? product.piece ?? PORTION, text) }]);
  const dish = shop.dishes.flatMap((row) => row.words.filter((word) => beginsWith(plain, word)).map((word) => ({ row, word })))
    .sort((a, b) => b.word.length - a.word.length)[0]?.row;
  if (!dish) return [];
  if (dish.each && !gramsWritten(amount)) {
    const count = [...clean(amount), ...clean(name)].reduce((found, word) => found ?? readNumber(word), null) ?? 1;
    const half = clean(amount).reduce((sum, word) => sum + (ADDED[word] ?? 0), 0);
    return rounded(dish.uses.map((use) => ({ name: use.name, grams: use.grams * (count + half) })));
  }
  // A weight that was written belongs to the main ingredient
  const written = gramsIn(amount, null);
  const isWeight = gramsWritten(amount);
  const times = isWeight && written ? asBought(shop, dish.uses[0].name, written, text) / dish.uses[0].grams : 1;
  return rounded(dish.uses.map((use) => ({ name: use.name, grams: use.grams * times })));
}

// uses that came from the assistant may call a product by another name
const named = (shop, uses) => uses.map(({ name, grams }) => ({ name: ingredientName(shop, name).name, grams }));
function usesOfItem(shop, meals, item) {
  if (!item.uses) return usesOfFood(shop, meals, item);
  const product = productIn(shop, clean(item.name).filter((word) => readNumber(word) === null).join(' '), true);
  // A product that is eaten as it is comes from home, also when the assistant did not say so
  if (!item.uses.length && product) return usesOfFood(shop, meals, item);
  const pieces = piecesIn(product, item.name, item.amount ?? '');
  return notAlike(shop, item.name, named(shop, item.uses)).map((use) => (pieces && use.name === product.name ? { ...use, grams: pieces * product.piece } : use));
}
// Pasta or couscous flakes are not the rice that is at home, also when the assistant says so
const notAlike = (shop, name, uses) => {
  const [first] = clean(name);
  if (!shop.staples.includes(first)) return uses;
  return uses.filter((use) => !DRY.includes(use.name) || name.includes(use.name.split(' ')[0]));
};

// recipe and portions are optional. pot: what the assistant said about the whole pot.
export function usesOfDish(shop, meals, { name, recipe, made, pot = null }) {
  if (pot) return named(shop, pot);
  if (recipe) return usesOfRecipe(shop, recipe);
  return usesOfFood(shop, meals, { name, amount: '' }).map((use) => ({ ...use, grams: use.grams * (made || 1) }));
}

const KEEP_COOKED_DAYS = 90;

export function rememberCooked(kitchen, shop, meals, item, pot = null) {
  const before = kitchen.cooked?.find((row) => row.id === item.id);
  // A new date or new calories do not change what went into it
  if (before && !pot && before.name === item.name && before.recipe === (item.recipe ?? '') && before.made === (item.made ?? null)) return;
  const time = before?.time ?? item.since;
  const oldest = new Date(Date.now() - KEEP_COOKED_DAYS * 86400000).toISOString();
  kitchen.cooked = [...(kitchen.cooked ?? []).filter((row) => row.id !== item.id && row.time > oldest),
    { id: item.id, name: item.name, time, made: item.made ?? null, recipe: item.recipe ?? '', uses: usesOfDish(shop, meals, { ...item, pot }) }];
}

// ---- What went out ----

// Rows of { time, food, name, grams }. Food from the fridge was already counted when it was cooked,
// and food that was eaten out never came from home.
export function usesSince(shop, meals, kitchen, history) {
  const eaten = history.flatMap(({ food_log: log }) => eatenEntries(log))
    .filter((entry) => entry.place !== 'out' && entry.source !== 'fridge' && entry.slot !== DRINK.id)
    // A food that came out of a dish in the fridge was counted with the dish
    .flatMap((entry) => entry.items.filter((item) => item.box?.kind !== 'cooked').flatMap((item) => usesOfItem(shop, meals, item).map((use) => ({ ...use, time: entry.time, food: item.name }))));
  const cooked = (kitchen.cooked ?? []).flatMap((dish) => dish.uses.map((use) => ({ ...use, time: dish.time, food: dish.name })));
  return [...eaten, ...cooked].sort((a, b) => b.time.localeCompare(a.time));
}

// ---- What is left ----

// Vegetables that nobody logged are not at home forever
const LASTS_DAYS = { 'ירקות ופירות': 21, 'מקרר וביצים': 35 };
// Less than this part of what was bought is only a leftover
const LEFTOVER = 0.05;
// and so is less than a quarter of one piece, or a few bites of a big one
const leftover = (shop, { name, grams }) => Math.max(grams * LEFTOVER, Math.min(40, (productNamed(shop, name)?.piece ?? 0) / 4));

function isTooOld(shop, kitchen, row, now) {
  const days = LASTS_DAYS[groupOf(shop, row.name)];
  return days && placeOf(shop, kitchen, row.name) !== 'freezer' && row.since < addDays(now, -days);
}

// ready: meals that were cooked yesterday for today too, so their food is no longer in the bag.
// Returns rows of { name, left, grams, since, uses }. left is null when it is not measured.
export function stockAt({ kitchen, history, meals, shop, now, ready = [] }) {
  const all = [...usesSince(shop, meals, kitchen, history), ...ready.flatMap((meal) => usesOfMeal(shop, meal).map((use) => ({ ...use, time: '9999', food: meal.name })))];
  // "Ground meat" can be beef or turkey, so it is the one that is at home
  const has = (name) => kitchen.home.some((row) => row.name === name);
  const swap = !has('בקר טחון') && has('הודו טחון');
  const nameOf = (use) => (swap && use.name === 'בקר טחון' ? 'הודו טחון' : use.name);
  const rows = kitchen.home.filter((row) => !isTooOld(shop, kitchen, row, now)).map((row) => {
    const uses = all.filter((use) => nameOf(use) === row.name && use.time > row.since);
    const left = row.grams === null ? null : Math.max(0, row.grams - uses.reduce((sum, { grams }) => sum + grams, 0));
    return { ...row, left, uses };
  }).filter((row) => row.left === null || row.left >= leftover(shop, row));
  // Raw meat in the fridge or the freezer has a date and no weight
  for (const item of kitchen.items) {
    const { name } = ingredientName(shop, item.name);
    if (item.kind !== 'cooked' && !rows.some((row) => row.name === name)) rows.push({ name, left: null, grams: null, since: item.since, uses: [], isBox: true });
  }
  return rows;
}

// ---- Putting in, and correcting ----

const without = (rows, name) => rows.filter((row) => row.name !== name);

// left: how much there was before the purchase
export function putAtHome(kitchen, name, grams, from, left = 0, since = new Date().toISOString()) {
  const old = kitchen.home.find((row) => row.name === name);
  // A corrected amount is still the same food, bought when it was bought
  const fresh = from === 'fixed' ? old?.fresh ?? old?.since : null;
  if (from !== 'fixed') forgetMarks(kitchen, name);
  kitchen.home = [...without(kitchen.home, name), { name, grams: grams === null || left === null ? null : Math.round(grams + left), since, from, ...(fresh && { fresh }), ...(from === 'list' && grams !== null && { bought: Math.round(grams) }) }];
  kitchen.to_buy = kitchen.to_buy.filter((other) => other !== name);
  buyAgain(kitchen, name);
}

// The first version kept { name, amount, covers }: how much the menu needed, until the end of its week.
// Those purchases stay, in the sizes that a shop sells.
export const isOldKitchen = (kitchen) => kitchen.home.some((row) => row.grams === undefined);

export function upgradeKitchen(kitchen, shop, meals, now = new Date().toISOString()) {
  const days = kitchen.home.map((row) => row.covers).filter(Boolean).sort();
  const bought = (covers) => (covers ? `${addDays(covers, -6)}T16:00:00.000Z` : now);
  for (const item of kitchen.items) {
    if (item.kind === 'cooked' && !(kitchen.cooked ?? []).some(({ id }) => id === item.id)) rememberCooked(kitchen, shop, meals, item);
  }
  kitchen.home = kitchen.home.map((row) => {
    if (row.grams !== undefined) return row;
    const product = productNamed(shop, row.name);
    const grams = row.amount ? boughtGrams(product, row.amount) : product?.pack ?? null;
    return { name: row.name, grams, since: bought(row.covers ?? days[0]), from: row.amount ? 'list' : 'before' };
  });
}

// ---- The sizes that a shop sells ----

const upTo = (value, step) => Math.ceil(Number((value / step).toFixed(3))) * step;

// A little more than a whole pack does not need another one
export function boughtGrams(product, grams) {
  const step = product?.pack ?? product?.piece;
  if (step) return Math.max(1, Math.ceil(grams / step - 0.15)) * step;
  return upTo(grams, grams < 50 ? 10 : 50);
}

// What is bought when a line of the shopping list is ticked, and how it is written there
export function purchase(shop, { name, missing, others, byHand }) {
  const product = productNamed(shop, name);
  if (byHand) return { grams: product?.pack ?? null, text: '' };
  if (product?.asNeeded && !product.pack) return { grams: null, text: '' };
  const counted = others.map(([unit, count]) => (unit === 'יחידה' ? String(Math.ceil(count)) : `${short(count)} ${unit}`)).join(' ועוד ');
  if (!missing) return { grams: null, text: counted };
  const grams = boughtGrams(product, missing);
  return { grams, text: [gramsText(shop, name, grams), counted].filter(Boolean).join(' ועוד ') };
}

const short = (value) => String(Number(value.toFixed(1)));
const LIQUIDS = ['משקה סויה', 'מי קוקוס'];

// 300 grams, 1.5 litres, 4 eggs, 2 cans
export function gramsText(shop, name, grams) {
  const product = productNamed(shop, name);
  if (product?.piece) {
    const count = Math.round((grams / product.piece) * 2) / 2;
    if (count === 1 && product.one) return product.one;
    if (count === 0.5) return 'חצי';
    if (count < 0.5) return 'מעט';
    return [short(count), product.many].filter(Boolean).join(' ');
  }
  const isLiquid = LIQUIDS.includes(name);
  if (grams >= 1000) return `${short(grams / 1000)} ${isLiquid ? 'ליטר' : 'ק"ג'}`;
  return `${grams >= 50 ? Math.round(grams / 10) * 10 : Math.round(grams)} ${isLiquid ? 'מ"ל' : 'גרם'}`;
}

export const leftText = (shop, row) => (row.left === null ? 'יש' : gramsText(shop, row.name, row.left));

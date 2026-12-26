// Can a meal be made from what is at home? Used for what is offered today and for the meals to swap with. No page code here.
import { timeOn } from './calc.js';
import { groupOf, ingredientName, placeOf } from './groceries.js';
import { endingGroceries, isUnsafe } from './keeping.js';
import { freshness, isFrozen } from './kitchen.js';
import { usesOfMeal } from './stock.js';

const MEAT = 'בשר ודגים';
const SEASONING = 'שמנים, רטבים ותבלינים';
// A meal is still the same meal without these
const CAN_SKIP = new Set(['לימונים', 'בצלים', 'שום', 'חסה']);
// What does the same work, when the first one is not at home
const INSTEAD = {
  'לחם מלא': [['פיתות מקמח מלא', 'פיתה במקום לחם'], ['טורטיות מקמח מלא', 'טורטייה במקום לחם']],
  'ירקות מוקפצים קפואים': [['ברוקולי', 'עם ירקות טריים'], ['גזרים', 'עם ירקות טריים'], ['קישואים', 'עם ירקות טריים']],
  'עגבניות מרוסקות': [['עגבניות', 'עם עגבניות טריות']],
  'בקר טחון': [['הודו טחון', 'הודו במקום בקר']],
};
// This part of an amount is enough
const ENOUGH = 0.6;
// When a meal is eaten at the latest, and the hours that frozen meat needs before it
const EATEN_BY = { breakfast: '11:00', lunch: '16:00', snack: '18:30', dinner: '20:00' };
const THAWING = 6;

// stock: from stockAt. Returns { names, ending, missing, isEnough, isStale }.
export function homeCheck({ shop, kitchen, stock, date, now = new Date() }) {
  const ending = endingGroceries(shop, kitchen, stock, now);
  const unsafe = new Set(ending.filter(isUnsafe).map(({ name }) => name));
  const old = new Set(ending.filter(({ keep }) => keep.state === 'over').map(({ name }) => name));
  const nameOf = (item) => ingredientName(shop, item.name).name;
  const names = new Set(['מים', ...stock.map(({ name }) => name).filter((name) => !unsafe.has(name)), ...kitchen.items.filter((item) => !isFrozen(item) && freshness(item, now) !== 'over').map(nameOf)]);
  const rows = new Map(stock.map((row) => [row.name, row]));

  const isEnough = (name, grams) => !Number.isFinite(rows.get(name)?.left) || rows.get(name).left >= grams * ENOUGH;
  // Meat from the freezer is not there for a meal that is soon
  const isStillFrozen = (name, slot) => groupOf(shop, name) === MEAT
    && (placeOf(shop, kitchen, name) === 'freezer' || kitchen.items.some((item) => isFrozen(item) && nameOf(item) === name))
    && !kitchen.items.some((item) => !isFrozen(item) && nameOf(item) === name)
    && Date.parse(timeOn(date, EATEN_BY[slot])) - now < THAWING * 3600000;

  // Rows of { name, isSmall, instead }. isSmall: the meal can be made without it. instead: what at home does the same work.
  const missing = (meal, slot) => meal.ingredients.filter(({ box }) => !box).flatMap((ingredient) => {
    const { name } = ingredientName(shop, ingredient.item);
    const grams = usesOfMeal(shop, { ingredients: [ingredient] })[0]?.grams ?? 0;
    const isHere = (product) => names.has(product) && isEnough(product, grams) && !isStillFrozen(product, slot);
    if (name === 'מים' || isHere(name)) return [];
    const [, instead = null] = INSTEAD[name]?.find(([product]) => isHere(product)) ?? [];
    return [{ name, instead, isSmall: Boolean(instead) || CAN_SKIP.has(name) || groupOf(shop, name) === SEASONING }];
  });
  const isStale = (meal) => meal.ingredients.some(({ item, box }) => !box && old.has(ingredientName(shop, item).name));
  return { names, ending, missing, isEnough, isStale };
}

// The names of what has to be bought
export const toBuyOf = (missing) => [...new Set(missing.filter(({ isSmall }) => !isSmall).map(({ name }) => name))];

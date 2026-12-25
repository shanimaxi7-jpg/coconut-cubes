// The rules of the shopping list and of the groceries at home. No page code here.
// shop: the file data/shopping.json, with the products and how they are sold, and the groups.

export const DAYS = 7;
const OTHER = 'שונות';

// ---- Names ----

const plainName = (item) => item.replace(/\(.*?\)/g, '').split(',')[0].replace(/\s+/g, ' ').trim();
const beginsWith = (name, start) => name === start || name.startsWith(`${start} `);

// The product with the longest name that the ingredient begins with, so potatoes are not apples
function findProduct({ products }, name) {
  let best = null;
  for (const product of products) {
    for (const start of product.match) {
      if (beginsWith(name, start) && start.length > (best?.length ?? 0)) best = { product, length: start.length };
    }
  }
  return best?.product;
}

export const productNamed = (shop, name) => shop.products.find((product) => product.name === name);

// The product that a text speaks about. In "2 hard eggs" it is not the first word.
// fromStart: only when the text begins with it, so a cake with apples is not apples.
export function productIn(shop, text, fromStart = false) {
  const words = plainName(text).split(' ');
  for (let index = 0; index < (fromStart ? 1 : words.length); index += 1) {
    const product = findProduct(shop, words.slice(index).join(' '));
    if (product) return product;
  }
  return null;
}

// How an ingredient, or food in the fridge, is called in the lists
export function ingredientName(shop, text) {
  const name = plainName(text);
  const product = findProduct(shop, name);
  return { name: product?.name ?? name, asNeeded: Boolean(product?.asNeeded) };
}

// What was typed by hand joins a product only when it is exactly the same, so white bread stays white bread
export function groceryName(shop, text) {
  const name = plainName(text);
  return (productNamed(shop, name) ?? shop.products.find((product) => product.match.includes(name)))?.name ?? name;
}

export const groupNames = (shop) => [...shop.groups.map((group) => group.name), OTHER];

// Looks at the words from the first to the last: a sauce with tomatoes is a sauce
export function groupOf(shop, name) {
  const product = productNamed(shop, name) ?? findProduct(shop, name);
  if (product) return product.group;
  const words = name.split(' ');
  for (let index = 0; index < words.length; index += 1) {
    const rest = words.slice(index).join(' ');
    const matches = shop.groups.flatMap((group) => group.words.filter((word) => beginsWith(rest, word)).map((word) => ({ group: group.name, word })));
    if (matches.length) return matches.sort((a, b) => b.word.length - a.word.length)[0].group;
  }
  return OTHER;
}

// ---- Where a grocery is kept ----

export const PLACES = [
  { id: 'fridge', name: 'מקרר', to: 'למקרר', in: 'במקרר' },
  { id: 'freezer', name: 'מקפיא', to: 'למקפיא', in: 'במקפיא' },
  { id: 'cupboard', name: 'מזווה', to: 'למזווה', in: 'במזווה' },
];

// kitchen.places: where a grocery was moved by hand, by its name. It is kept for the next time it is bought.
export function placeOf(shop, kitchen, name) {
  const usual = Object.entries(shop.places).find(([, names]) => names.some((start) => beginsWith(name, start)));
  return kitchen.places?.[name] ?? usual?.[0] ?? shop.groups.find((group) => group.name === groupOf(shop, name))?.place ?? 'cupboard';
}

export function setPlace(shop, kitchen, name, place) {
  // The clock starts again when something enters or leaves the freezer. The rules are in keeping.js.
  const from = placeOf(shop, kitchen, name);
  if (from !== place && [from, place].includes('freezer')) kitchen.marks = { ...kitchen.marks, [name]: { moved: { from, time: new Date().toISOString() } } };
  kitchen.places = { ...kitchen.places, [name]: place };
}

// ---- Groceries at home ----

// kitchen.home: what is at home, in grams. The rules are in stock.js.
// kitchen.to_buy: names that were added by hand.
// kitchen.not_buying: names that were taken off the list without buying them, also when the menu needs them.
// A name leaves it when it is brought back, added by hand, or enters the home.

const without = (rows, name) => rows.filter((row) => row.name !== name);
const notBuying = (kitchen) => kitchen.not_buying ?? [];

// What was known about the old one: opened, moved, the date on its package
export function forgetMarks(kitchen, name) {
  if (kitchen.marks?.[name]) kitchen.marks = Object.fromEntries(Object.entries(kitchen.marks).filter(([other]) => other !== name));
}

export function buyAgain(kitchen, name) {
  if (notBuying(kitchen).includes(name)) kitchen.not_buying = kitchen.not_buying.filter((other) => other !== name);
}

export function dontBuy(kitchen, name) {
  kitchen.to_buy = kitchen.to_buy.filter((other) => other !== name);
  kitchen.not_buying = [...notBuying(kitchen).filter((other) => other !== name), name];
}

export function setToBuy(kitchen, name) {
  forgetMarks(kitchen, name);
  kitchen.to_buy = [...kitchen.to_buy.filter((other) => other !== name), name];
  buyAgain(kitchen, name);
  kitchen.home = without(kitchen.home, name);
}

export function removeGrocery(kitchen, name) {
  forgetMarks(kitchen, name);
  kitchen.home = without(kitchen.home, name);
  kitchen.to_buy = kitchen.to_buy.filter((other) => other !== name);
}

// For taking back one step: how one grocery was before it
export const groceryBefore = (kitchen, name) => ({ name, row: kitchen.home.find((row) => row.name === name), toBuy: kitchen.to_buy.includes(name), isOff: notBuying(kitchen).includes(name), mark: kitchen.marks?.[name] });

export function restoreGrocery(kitchen, { name, row, toBuy, isOff, mark }) {
  removeGrocery(kitchen, name);
  if (isOff) dontBuy(kitchen, name);
  else buyAgain(kitchen, name);
  if (row) kitchen.home.push(row);
  if (toBuy) kitchen.to_buy.push(name);
  if (mark) kitchen.marks = { ...kitchen.marks, [name]: mark };
}

// ---- The shopping list ----

// About how many grams there are in one of each. A piece of a product comes from the product itself.
const UNIT_GRAMS = { גרם: 1, 'מ"ל': 1, כפית: 5, כף: 15, פרוסה: 35 };
// Missing less than this part of one piece, or of what is needed, is not a reason to go to the shop
const SMALL_PIECE = 0.35;
const SMALL_PART = 0.1;

// menus: the menus of the coming days, from today. stock: what is left at home, from stock.js.
// Every ingredient is one line, also when the meals use different units or wordings.
// Returns the lines to buy, with what is still missing, the names that are left out because they are at home,
// and the names that were taken off the list.
export function shoppingList(menus, meals, shop, kitchen, stock) {
  const home = new Map(stock.map((row) => [row.name, row]));
  const items = new Map();
  for (const { id } of menus.flatMap((menu) => Object.values(menu))) {
    for (const { item, amount, unit, box } of meals.find((meal) => meal.id === id)?.ingredients ?? []) {
      // It is already cooked, in the fridge
      if (box) continue;
      const plain = plainName(item);
      const product = findProduct(shop, plain);
      const name = product?.name ?? plain;
      const line = items.get(name) ?? { product, needed: 0, others: new Map() };
      const unitGrams = UNIT_GRAMS[unit] ?? product?.piece;
      if (unitGrams) line.needed += Number(amount) * unitGrams;
      else line.others.set(unit, (line.others.get(unit) ?? 0) + Number(amount));
      items.set(name, line);
    }
  }

  const lines = [];
  const leftOut = [];
  const off = notBuying(kitchen);
  for (const [name, { product, needed, others }] of items) {
    const row = home.get(name);
    const missing = row?.left === null ? 0 : Math.max(0, needed - (row?.left ?? 0));
    const isSmall = row && (missing <= needed * SMALL_PART || missing <= (product?.piece ?? 0) * SMALL_PIECE);
    if ((row && isSmall) && !kitchen.to_buy.includes(name)) leftOut.push(name);
    else if (!off.includes(name)) lines.push({ name, missing: Math.round(missing || needed), others: [...others], byHand: false });
  }
  for (const name of kitchen.to_buy) if (!items.has(name)) lines.push({ name, missing: null, others: [], byHand: true });
  return { lines, leftOut, off };
}

// The meals of the coming days that need a grocery: rows of { index, slot, meal }, index is the day from today
export function mealsWith(menus, meals, shop, name) {
  return menus.flatMap((menu, index) => Object.entries(menu)
    .filter(([, { id }]) => needs(meals.find((meal) => meal.id === id), shop, name)).map(([slot, meal]) => ({ index, slot, meal })));
}

export const needs = (meal, shop, name) => Boolean(meal?.ingredients.some(({ item }) => ingredientName(shop, item).name === name));

export function byGroup(lines, shop) {
  return groupNames(shop)
    .map((name) => ({ name, lines: lines.filter((line) => groupOf(shop, line.name) === name).sort((a, b) => a.name.localeCompare(b.name, 'he')) }))
    .filter((group) => group.lines.length);
}

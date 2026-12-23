// The rules of the shopping list and of the groceries at home. No page code here.
// shop: the file data/shopping.json, with the products and how they are sold, and the groups.
import { addDays, round1 } from './calc.js';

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

const productNamed = (shop, name) => shop.products.find((product) => product.name === name);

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

export function setPlace(kitchen, name, place) {
  kitchen.places = { ...kitchen.places, [name]: place };
}

// ---- Groceries at home ----

// kitchen.home: rows of { name, covers, amount }. Oil and salt stay until they run out, and covers is null.
// Tomatoes are bought for the menu of a week: covers is its last day, and amount is how much was needed.
// kitchen.to_buy: names that were added by hand.

export const atHome = (kitchen, now) => kitchen.home.filter((row) => !row.covers || row.covers >= now);

const without = (rows, name) => rows.filter((row) => row.name !== name);

export function setAtHome(kitchen, shop, name, now, amount = null) {
  const product = productNamed(shop, name);
  const forWeek = amount !== null || (product && !product.asNeeded);
  kitchen.home = [...without(atHome(kitchen, now), name), { name, covers: forWeek ? addDays(now, DAYS - 1) : null, amount }];
  kitchen.to_buy = kitchen.to_buy.filter((other) => other !== name);
}

export function setToBuy(kitchen, name) {
  kitchen.to_buy = [...kitchen.to_buy.filter((other) => other !== name), name];
  kitchen.home = without(kitchen.home, name);
}

export function removeGrocery(kitchen, name) {
  kitchen.home = without(kitchen.home, name);
  kitchen.to_buy = kitchen.to_buy.filter((other) => other !== name);
}

// For taking back one step: how one grocery was before it
export const groceryBefore = (kitchen, name) => ({ name, row: kitchen.home.find((row) => row.name === name), toBuy: kitchen.to_buy.includes(name) });

export function restoreGrocery(kitchen, { name, row, toBuy }) {
  removeGrocery(kitchen, name);
  if (row) kitchen.home.push(row);
  if (toBuy) kitchen.to_buy.push(name);
}

// ---- The shopping list ----

// About how many grams there are in one of each. A piece of a product comes from the product itself.
const UNIT_GRAMS = { גרם: 1, 'מ"ל': 1, כפית: 5, כף: 15, פרוסה: 35 };
const LIQUID = 'מ"ל';

const upTo = (value, step) => Math.ceil(round1(value) / step) * step;
const kilos = (value, big, small) => (value >= 1000 ? `${round1(upTo(value, 100) / 1000)} ${big}` : `${value} ${small}`);

function amountText({ product, grams, liquid, others }) {
  if (product?.asNeeded) return '';
  if (product?.piece) {
    // A little more than a whole number does not need another one
    const count = Math.max(1, Math.ceil(grams / product.piece - 0.15));
    return count === 1 && product.one ? product.one : [count, product.many].filter(Boolean).join(' ');
  }
  const weight = upTo(grams, grams < 50 ? 10 : 50);
  const parts = [...others].map(([unit, count]) => (unit === 'יחידה' ? String(Math.ceil(count)) : `${round1(count)} ${unit}`));
  if (weight) parts.unshift(liquid ? kilos(weight, 'ליטר', 'מ"ל') : kilos(weight, 'ק"ג', 'גרם'));
  return parts.join(' ועוד ');
}

// menus: the menus of the coming days, from today. Every ingredient is one line, also when the meals
// use different units or wordings. Returns the lines to buy, and the names that are left out.
export function shoppingList(menus, meals, shop, kitchen, now) {
  const home = new Map(atHome(kitchen, now).map((row) => [row.name, row]));
  const items = new Map();
  for (const [index, menu] of menus.entries()) {
    const date = addDays(now, index);
    for (const { id } of Object.values(menu)) {
      for (const { item, amount, unit } of meals.find((meal) => meal.id === id)?.ingredients ?? []) {
        const plain = plainName(item);
        const product = findProduct(shop, plain);
        const name = product?.name ?? plain;
        const line = items.get(name) ?? { product, needed: 0, grams: 0, liquid: false, others: new Map(), covered: 0 };
        const unitGrams = UNIT_GRAMS[unit] ?? product?.piece;
        const value = Number(amount) * (unitGrams ?? 1);
        line.needed += value;
        items.set(name, line);
        if (unit === LIQUID) line.liquid = true;

        // What is at home is used first. Only what goes over it has to be bought.
        const row = home.get(name);
        let left = value;
        if (row && (!row.covers || date <= row.covers)) {
          const available = row.amount === null ? Infinity : Math.max(0, row.amount - line.covered);
          line.covered += value;
          left = Math.max(0, value - available);
        }
        if (round1(left) <= 0) continue;
        if (unitGrams) line.grams += left;
        else line.others.set(unit, (line.others.get(unit) ?? 0) + left);
      }
    }
  }

  const lines = [];
  const leftOut = [];
  for (const [name, line] of items) {
    if (line.grams || line.others.size || kitchen.to_buy.includes(name)) lines.push({ name, needed: round1(line.needed), text: amountText(line), byHand: false });
    else leftOut.push(name);
  }
  for (const name of kitchen.to_buy) if (!items.has(name)) lines.push({ name, needed: null, text: '', byHand: true });
  return { lines, leftOut };
}

export function byGroup(lines, shop) {
  return groupNames(shop)
    .map((name) => ({ name, lines: lines.filter((line) => groupOf(shop, line.name) === name).sort((a, b) => a.name.localeCompare(b.name, 'he')) }))
    .filter((group) => group.lines.length);
}

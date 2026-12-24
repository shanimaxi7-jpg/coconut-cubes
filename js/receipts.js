// What was bought by photo, and what it cost. No page code here.
// A receipt: { id, bought_on, store, total, items, added_at }. bought_on is null when the receipt shows no date.
// Its items: { name, product, count, grams, paid, food }. product is the name in data/shopping.json, or null.
// grams is the weight in the shop, and paid is after discounts.
import { groceryName, productNamed } from './groceries.js';
import { putAtHome, shopGrams } from './stock.js';

const HOURS = 3600000;
const SAME_TRIP = 24 * HOURS;

export const nameAtHome = (shop, { name, product }) => product ?? groceryName(shop, name);

// How much enters the home, in the grams of the stock. null when it is not known.
export function gramsBought(shop, { name, product: productName, count, grams }) {
  const product = productNamed(shop, nameAtHome(shop, { name, product: productName }));
  if (product?.whole) {
    // "1" next to the weight of several is one line of the receipt, and not one fruit
    const isLine = count === 1 && grams > product.whole * 1.6;
    return count && !isLine ? count * product.piece : shopGrams(product, grams || product.whole);
  }
  if (product?.piece) {
    if (!count) return grams || (product.pack ?? product.piece);
    // "2" on the receipt is two packs of pitas and not two pitas
    return count * product.piece < (product.pack ?? 0) / 2 ? grams || count * product.pack : count * product.piece;
  }
  return grams || (product?.pack ? product.pack * (count || 1) : null);
}

// The same product on two lines of the receipt enters once, with both amounts
function byName(shop, items) {
  const rows = new Map();
  for (const item of items) {
    const name = nameAtHome(shop, item);
    const grams = gramsBought(shop, item);
    rows.set(name, rows.has(name) && rows.get(name) !== null && grams !== null ? rows.get(name) + grams : grams);
  }
  return rows;
}

// leftOf: how much of a product there is now. date: of the receipt, or null. from: 'photo', or 'hand' from the chat.
// What was already ticked on the same trip is not added a second time: the real amount replaces it.
export function bringHome(kitchen, shop, items, { leftOf, date = null, now = Date.now(), from = 'photo' }) {
  const noon = date && Date.parse(`${date}T12:00:00`);
  for (const [name, grams] of byName(shop, items)) {
    const row = kitchen.home.find((other) => other.name === name);
    const tripStart = Math.min(now, noon || now) - SAME_TRIP;
    if (row?.from === 'list' && Date.parse(row.since) > tripStart) {
      const before = row.grams - (row.bought ?? row.grams);
      if (grams !== null && row.grams !== null) row.grams = Math.round(before + grams);
      row.from = from;
      delete row.bought;
      continue;
    }
    // Something new was eaten from since the day it was bought, and not since the photo
    const since = !row && noon && noon < now ? noon : now;
    putAtHome(kitchen, name, grams, from, row ? leftOf(name) : 0, new Date(since).toISOString());
  }
}

// A line of the shopping list that something else was bought for. It is only a suggestion.
export function insteadOf(shop, item, listNames, suggested = '') {
  const name = nameAtHome(shop, item);
  if (listNames.includes(name)) return null;
  if (listNames.includes(suggested)) return suggested;
  const [first, ...rest] = name.split(' ');
  return (rest.length && listNames.find((other) => other.startsWith(`${first} `))) || null;
}

// The name of the store and the date can be read a little differently in another photo
export const isSameReceipt = (a, b) => Boolean(a.total && b.total) && Math.abs(a.total - b.total) < 1 && (!a.bought_on || !b.bought_on || a.bought_on === b.bought_on);

// ---- What it cost ----

export const monthOf = (receipt) => (receipt.bought_on ?? receipt.added_at).slice(0, 7);
const keyOf = (item) => item.product ?? item.name;
const agorot = (value) => Math.round(value * 100) / 100;
export const spent = (receipts) => agorot(receipts.reduce((sum, { total, items }) => sum + (total ?? items.reduce((all, { paid }) => all + (paid ?? 0), 0)), 0));

// The price of one kilo, or of one unit when there is no weight
export function unitPrice({ paid, grams, count }) {
  if (!paid) return null;
  if (grams) return { value: agorot((paid / grams) * 1000), unit: 'לק"ג' };
  return count > 1 ? { value: agorot(paid / count), unit: 'ליחידה' } : { value: paid, unit: 'למוצר' };
}

export function biggest(receipts, count = 5) {
  const sums = new Map();
  for (const item of receipts.flatMap(({ items }) => items)) if (item.paid) sums.set(keyOf(item), (sums.get(keyOf(item)) ?? 0) + item.paid);
  return [...sums].map(([name, paid]) => ({ name, paid: agorot(paid) })).sort((a, b) => b.paid - a.paid).slice(0, count);
}

// receipts: newest first. Every product that was bought more than once, with its prices, newest first.
export function priceHistory(receipts) {
  const rows = new Map();
  for (const receipt of receipts) {
    for (const item of receipt.items) {
      const price = unitPrice(item);
      if (!price) continue;
      const key = `${keyOf(item)}|${price.unit}`;
      const row = rows.get(key) ?? { name: keyOf(item), unit: price.unit, prices: [] };
      if (!row.prices.some(({ id }) => id === receipt.id)) row.prices.push({ id: receipt.id, value: price.value, store: receipt.store, date: receipt.bought_on ?? receipt.added_at.slice(0, 10) });
      rows.set(key, row);
    }
  }
  return [...rows.values()].filter(({ prices }) => prices.length > 1);
}

// What cost clearly more the last time than it did before
const CLEARLY = 1.1;
export const cheaperBefore = (receipts) => priceHistory(receipts).map(({ name, unit, prices: [last, ...older] }) => {
  const best = older.reduce((low, price) => (price.value < low.value ? price : low));
  return { name, unit, last, best };
}).filter(({ last, best }) => last.value > best.value * CLEARLY).sort((a, b) => b.last.value / b.best.value - a.last.value / a.best.value);

// Stores are compared only on the same products, and only when there are enough receipts to say something
const ENOUGH_RECEIPTS = 3;
const ENOUGH_PRODUCTS = 5;
export function compareStores(receipts) {
  const counts = new Map();
  for (const { store } of receipts) if (store) counts.set(store, (counts.get(store) ?? 0) + 1);
  const stores = [...counts].filter(([, count]) => count >= ENOUGH_RECEIPTS).map(([store]) => store);
  const history = priceHistory(receipts);
  const results = [];
  for (const [index, a] of stores.entries()) {
    for (const b of stores.slice(index + 1)) {
      const average = (prices, store) => { const own = prices.filter((price) => price.store === store); return own.length ? own.reduce((sum, { value }) => sum + value, 0) / own.length : null; };
      const ratios = history.map(({ prices }) => [average(prices, a), average(prices, b)]).filter(([x, y]) => x && y).map(([x, y]) => x / y);
      if (ratios.length < ENOUGH_PRODUCTS) continue;
      const ratio = ratios.reduce((sum, value) => sum + value, 0) / ratios.length;
      const [cheap, other, percent] = ratio < 1 ? [a, b, 1 - ratio] : [b, a, 1 - 1 / ratio];
      results.push({ cheap, other, percent: Math.round(percent * 100), products: ratios.length });
    }
  }
  return results.filter(({ percent }) => percent >= 3);
}

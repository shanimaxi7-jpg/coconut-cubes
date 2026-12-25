// Food that was written, said or photographed can be a dish that stands in the fridge. No page code here.
// A logged food that came from a dish has box: the dish as it was, with taken: how many portions left the fridge.
// taken is 0 when the portions are not counted. null is from an earlier version, or from the freezer: the whole box.
import { readNumber, stem } from './amounts.js';
import { freshness, isFrozen } from './kitchen.js';

const AMOUNTS = /^(קצת|מעט|שאריות|נשאר|מנה|מנות|של|עם|וחצי|ורבע|\d+.*)$/;
const clean = (text) => text.replace(/\(.*?\)/g, ' ').replace(/[(),.:]/g, ' ').split(/\s+/).filter(Boolean);
const stems = (name) => clean(name).filter((word) => readNumber(word) === null && !AMOUNTS.test(word)).map(stem);

// "Two schnitzels" that were saved as one portion are two portions of one schnitzel
export function counted(item) {
  const [first, ...rest] = clean(item.name);
  const count = readNumber(first);
  if (!(count > 1 && Number.isInteger(count)) || !rest.length || item.portions !== 1 || (item.made ?? 1) > 1) return item;
  const part = (value) => (Number.isFinite(value) ? Math.round(value / count) : value);
  return { ...item, name: rest.join(' '), portions: count, made: count, by_piece: true, calories: part(item.calories), protein: part(item.protein) };
}

// Which boxes a food can be. isClear: the food says everything that the name of the box says.
export function fridgeMatches(items, name) {
  const food = stems(name);
  if (!food.length) return [];
  return items.filter((item) => item.portions !== 0).map((item) => {
    const box = stems(item.name);
    if (!box.length) return null;
    const isAll = box.every((word) => food.includes(word));
    if (!isAll && !food.every((word) => box.includes(word))) return null;
    return { item, isClear: isAll && !isFrozen(item) };
  }).filter(Boolean).sort((a, b) => b.isClear - a.isClear || (freshness(a.item) === 'over') - (freshness(b.item) === 'over'));
}

// The one box that is clearly meant, or null when there is none or more than one. What is cooked comes before meat that was thawed.
export function clearMatch(items, name) {
  const clear = fridgeMatches(items, name).filter(({ isClear }) => isClear);
  const cooked = clear.filter(({ item }) => item.kind === 'cooked');
  const [found, ...more] = cooked.length ? cooked : clear;
  return found && !more.length ? found.item : null;
}

// How a box is written on the food that came from it
export function takeFrom(raw, amount = '') {
  const { portions, ...box } = counted(raw);
  if (isFrozen(box)) return { ...box, taken: null };
  if (!portions) return { ...box, taken: 0 };
  const words = clean(amount);
  const isCount = box.by_piece || words.some((word) => word === 'מנות');
  const isMeasure = words.some((word) => /^(גרם|גר|ג׳|ג'|כף|כפות|כפית|כפיות|כוס|כוסות)$/.test(word));
  const number = words.map(readNumber).find((value) => value !== null);
  return { ...box, taken: Math.min(portions, Math.max(1, isCount && !isMeasure && number ? Math.round(number) : 1)) };
}

// Food that came in without a form, such as from the chat
export function linkClear(items, kitchen) {
  const used = new Set();
  return items.map((food) => {
    const found = food.box ? null : clearMatch(kitchen.items.filter(({ id }) => !used.has(id)), food.name);
    if (!found) return food;
    used.add(found.id);
    return { ...food, box: takeFrom(found, food.amount) };
  });
}

const boxesOf = (foods) => foods.map(({ box }) => box).filter(Boolean);
export const hasBox = (foods) => boxesOf(foods).length > 0;

// before and after: the foods of a meal, when it is saved, corrected or deleted. What is no longer in it goes back.
export function moveBoxes(kitchen, before, after) {
  const rows = new Map();
  for (const [boxes, sign] of [[boxesOf(before), -1], [boxesOf(after), 1]]) {
    for (const box of boxes) {
      const row = rows.get(box.id) ?? { box, count: 0, whole: 0 };
      if (box.taken === null) row.whole += sign;
      else row.count += sign * box.taken;
      rows.set(box.id, row);
    }
  }
  for (const { box, count, whole } of rows.values()) {
    const { taken, ...saved } = box;
    const index = kitchen.items.findIndex(({ id }) => id === box.id);
    if (whole > 0 && index >= 0) kitchen.items.splice(index, 1);
    if (whole < 0 && index < 0) kitchen.items.push(saved);
    if (!count) continue;
    if (index < 0) {
      if (count < 0) kitchen.items.push({ ...saved, portions: -count });
      continue;
    }
    const item = counted(kitchen.items[index]);
    // A dish whose portions are not counted stays until it is marked as finished
    if (!item.portions) continue;
    item.portions -= count;
    if (item.portions > 0) kitchen.items[index] = item;
    else kitchen.items.splice(index, 1);
  }
}

export function boxText(box, item = null) {
  if (box.taken === null) return box.name;
  const { portions } = item ? counted(item) : {};
  return box.taken > 0 && portions > 1 ? `${box.name}, ${box.taken} מתוך ${portions}` : box.name;
}

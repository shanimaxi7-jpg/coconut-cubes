// Saves the rows that were approved in the chat, and takes them back. Every part can be repeated after a lost
// connection without counting twice.
import { today } from './calc.js';
import { addMeal, getDay, readyKitchen, setMeal, state, stockNow, syncGoal, updateDay, updateKitchen } from './data.js';
import { isDish } from './day-plan.js';
import { hasBox, linkClear } from './from-fridge.js';
import { applyToDay, applyToKitchen, atHome, differences, fieldsOf, isKitchen, takeBack } from './happened.js';
import { setWorkout } from './workout-edit.js';

// How many messages can be taken back in the kitchen
const KEPT = 5;

export const contextNow = (shop, performed) => ({
  shop, performed, meals: state.meals, stock: stockNow(), drinks: state.profile.drinks, workoutPlan: state.profile.workout_plan, exercises: state.exercises,
});

const pick = (day) => structuredClone(Object.fromEntries(Object.keys(fieldsOf(true)).map((field) => [field, day[field]])));

// Changes a day and returns what was different, for the way back
async function changeDay(date, rows, context, items, now, also = () => {}) {
  let changes = [];
  await updateDay(date, (day) => {
    const before = pick(day);
    for (const row of rows) {
      if (row.kind === 'workout') setWorkout(day, row.workout);
      else if (row.kind === 'meal') day.menu[row.slot] = { id: row.saved.id, name: row.saved.name, calories: row.saved.calories, protein: row.saved.protein, chosen: true };
      else applyToDay(day, row, context, { items: items.get(row.id), now, isToday: date === today() });
    }
    changes = differences(before, pick(day), fieldsOf(true));
    also(day, changes);
  });
  return changes;
}

// mark: writes on the message, in the same save as the food of today. It gets the day and what is needed to take it back.
// Returns a dish that was eaten from and whose portions are not counted, or null.
// date: the day of the chat, which can already be yesterday when it is saved
export async function saveRows({ id, date: chatDate }, rows, view, mark) {
  const now = new Date();
  const shop = await readyKitchen();
  const context = contextNow(shop, view.performed);
  const { kitchen } = state.profile;
  const items = new Map(rows.filter(({ kind }) => kind === 'ate').map((row) => [row.id, row.out ? row.items : linkClear(row.items, kitchen)]));
  const found = new Map(rows.filter(isKitchen).map((row) => [row.id, atHome(shop, kitchen, row.name)]));
  const inDay = rows.filter((row) => !isKitchen(row));
  const undo = { days: [], menus: [], kitchen: false };

  for (const row of inDay.filter(({ kind }) => kind === 'meal')) {
    row.saved = state.meals.find((meal) => meal.name === row.meal.name && meal.source === 'ai') ?? await addMeal(row.slot, row.meal);
    if (row.date > today()) {
      const before = (await getDay(row.date)).menu[row.slot]?.id ?? null;
      if (before === row.saved.id) continue;
      await setMeal(row.date, row.slot, row.saved);
      undo.menus.push({ date: row.date, slot: row.slot, before, after: row.saved.id });
    }
  }
  const forDay = (date) => inDay.filter((row) => row.date === date && !(row.kind === 'meal' && date > today()));
  for (const date of new Set(inDay.map((row) => row.date))) {
    if (date === chatDate || !forDay(date).length) continue;
    undo.days.push({ date, changes: await changeDay(date, forDay(date), context, items, now) });
  }

  const inKitchen = rows.filter((row) => isKitchen(row) || hasBox(items.get(row.id) ?? []));
  if (inKitchen.length) {
    undo.kitchen = true;
    // What was bought came home before it was eaten
    const earlier = new Date(now - 1000);
    await updateKitchen((next) => {
      if (next.undo?.some((other) => other.id === id)) return;
      const before = structuredClone(next);
      for (const row of inKitchen) applyToKitchen(next, { ...row, isPast: row.date < today() }, context, { items: items.get(row.id), found: found.get(row.id), now: earlier });
      next.undo = [...(next.undo ?? []).slice(1 - KEPT), { id, changes: differences(before, next, fieldsOf(false)) }];
    });
  }

  await changeDay(chatDate, forDay(chatDate), context, items, now, (day, changes) => mark(day, { ...undo, days: [...undo.days, { date: chatDate, changes }] }));
  if (rows.some(({ kind }) => kind === 'weighed') && state.profile.start_weight) await syncGoal();

  const open = [...items.values()].flat().map(({ box }) => box).find((box) => box?.taken === 0);
  const item = open && state.profile.kitchen.items.find((other) => other.id === open.id);
  return item && isDish(shop, item) ? item : null;
}

export const canUndo = ({ id, undo }) => Boolean(undo) && (!undo.kitchen || Boolean(state.profile.kitchen.undo?.some((other) => other.id === id)));

// Returns false when something was changed again since then, and was left as it is
export async function undoRows({ id, undo, date: chatDate }, mark) {
  let isAll = true;
  if (undo.kitchen) {
    let isWhole = true;
    await updateKitchen((kitchen) => {
      const saved = kitchen.undo?.find((other) => other.id === id);
      if (!saved) return;
      isWhole = takeBack(kitchen, saved.changes, fieldsOf(false));
      kitchen.undo = kitchen.undo.filter((other) => other !== saved);
    });
    isAll = isWhole;
  }
  for (const { date, slot, before, after } of undo.menus) {
    const meal = state.meals.find((other) => other.id === before);
    if (meal && (await getDay(date)).menu[slot]?.id === after) await setMeal(date, slot, meal);
    else isAll = false;
  }
  const back = (changes) => (day) => { if (!takeBack(day, changes, fieldsOf(true))) isAll = false; };
  const isChat = ({ date }) => date === chatDate;
  for (const { date, changes } of undo.days.filter((day) => !isChat(day))) await updateDay(date, back(changes));
  await updateDay(chatDate, (day) => {
    back(undo.days.find(isChat)?.changes ?? [])(day);
    mark(day);
  });
  if (undo.days.some(({ changes }) => changes.some(({ field }) => field === 'weight')) && state.profile.start_weight) await syncGoal();
  return isAll;
}

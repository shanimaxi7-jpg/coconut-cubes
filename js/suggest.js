// What to eat now: portions from the fridge first, and then meals from what is at home. No page code here.
import { EXTRA, ONLY_BY_CHOICE, isReplaced, timeText } from './calc.js';
import { atHome, ingredientName } from './groceries.js';
import { edible, freshness, isFrozen } from './kitchen.js';

// The first of these that has not ended yet, by the clock in Israel
const HOURS = [['breakfast', '11:00'], ['lunch', '16:00'], ['snack', '18:30'], ['dinner', '24:00']];
export const slotForTime = (now) => HOURS.find(([, end]) => timeText(now) < end)[0];

const isLogged = (day, slot) => day.food_log.some((entry) => entry.slot === slot && entry.source !== 'sweet');
// A second dinner is an extra meal, so it does not join the first one
export const freeSlot = (day, slot) => (isLogged(day, slot) ? EXTRA.id : slot);

// Oils and spices matter less than the food itself
const SMALL_PART = 0.25;

// ready: the slots with a meal that was already cooked yesterday.
// Returns { fits, options }: the best options first. When nothing fits, the lightest ones.
export function suggestNow({ day, meals, kitchen, shop, left, ready = [], now = new Date() }) {
  const slot = slotForTime(now);
  const types = isLogged(day, slot) ? ['snack', slot] : [slot, 'snack'];
  const raw = kitchen.items.filter((item) => !isFrozen(item) && freshness(item, now) !== 'over');
  const soon = new Set(raw.filter((item) => freshness(item, now) === 'soon').map((item) => ingredientName(shop, item.name).name));
  const home = new Set(['מים', ...atHome(kitchen, day.date).map((row) => row.name), ...raw.map((item) => ingredientName(shop, item.name).name)]);

  const boxes = edible(kitchen.items, now).filter((item) => Number.isFinite(item.calories))
    .map((item) => ({ item, calories: item.calories, slot: freeSlot(day, slot) }));

  const options = meals.filter((meal) => types.includes(meal.meal_type)).map((meal) => {
    const names = meal.ingredients.map(({ item }) => ingredientName(shop, item));
    const onMenu = day.menu[meal.meal_type]?.id === meal.id && !isReplaced(day.food_log, meal.meal_type);
    const isReady = onMenu && ready.includes(meal.meal_type);
    const missing = isReady ? [] : names.filter(({ name }) => !home.has(name));
    const cost = missing.reduce((sum, { asNeeded }) => sum + (asNeeded ? SMALL_PART : 1), 0)
      + types.indexOf(meal.meal_type) * 2
      - (names.some(({ name }) => soon.has(name)) ? 5 : 0) - (onMenu ? 4 : 0) - (isReady ? 5 : 0);
    return { meal, calories: meal.calories, slot: freeSlot(day, meal.meal_type), missing: missing.map(({ name }) => name), onMenu, isReady, cost };
  })
    // What was already eaten from the menu is not offered again. Dairy only when all of it is at home.
    .filter(({ meal, onMenu, missing }) => !(onMenu && isLogged(day, meal.meal_type)) && !(meal.tags.includes(ONLY_BY_CHOICE) && missing.length))
    .sort((a, b) => a.cost - b.cost || a.meal.name.localeCompare(b.meal.name, 'he'));

  const fitting = (list) => list.filter(({ calories }) => calories <= left);
  const fittingBoxes = fitting(boxes);
  const fittingMeals = fitting(options);
  if (fittingBoxes.length + fittingMeals.length) return { fits: true, options: [...fittingBoxes.slice(0, 2), ...fittingMeals.slice(0, 1), ...fittingBoxes.slice(2), ...fittingMeals.slice(1)] };
  return { fits: false, options: [...boxes, ...options].sort((a, b) => a.calories - b.calories).slice(0, 3) };
}

// What to eat now: portions from the fridge and meals from what is at home, and then other ideas. No page code here.
import { EXTRA, ONLY_BY_CHOICE, boxesOfMeal, isReplaced, timeText } from './calc.js';
import { dishNumbers, isDish } from './day-plan.js';
import { ingredientName } from './groceries.js';
import { edible, freshness, isFrozen } from './kitchen.js';
import { endingGroceries, isUnsafe } from './keeping.js';
import { stockAt } from './stock.js';

// The first of these that has not ended yet, by the clock in Israel
const HOURS = [['breakfast', '11:00'], ['lunch', '16:00'], ['snack', '18:30'], ['dinner', '24:00']];
export const slotForTime = (now) => HOURS.find(([, end]) => timeText(now) < end)[0];

const isLogged = (day, slot) => day.food_log.some((entry) => entry.slot === slot && entry.source !== 'sweet');
// A second dinner is an extra meal, so it does not join the first one
export const freeSlot = (day, slot) => (isLogged(day, slot) ? EXTRA.id : slot);

// Oils and spices matter less than the food itself
const SMALL_PART = 0.25;

// ready: the slots with a meal that was already cooked yesterday.
// Returns { fits, home, ideas }: what is at hand with the best first, and other meals in a new order
// every time. When nothing fits, ideas has the lightest options.
export function suggestNow({ day, meals, kitchen, shop, history, left, ready = [], now = new Date() }) {
  const slot = slotForTime(now);
  const types = slot === 'snack' ? ['snack', isLogged(day, 'dinner') ? 'lunch' : 'dinner'] : isLogged(day, slot) ? ['snack', slot] : [slot, 'snack'];
  const raw = kitchen.items.filter((item) => !isFrozen(item) && freshness(item, now) !== 'over');
  const stock = stockAt({ kitchen, history, meals, shop, now: day.date });
  const ending = endingGroceries(shop, kitchen, stock, now);
  const unsafe = ending.filter(isUnsafe).map(({ name }) => name);
  const soon = new Set([...raw.filter((item) => freshness(item, now) === 'soon').map((item) => ingredientName(shop, item.name).name), ...ending.filter(({ keep }) => keep.state === 'soon').map(({ name }) => name)]);
  const names = new Set(['מים', ...stock.map((row) => row.name).filter((name) => !unsafe.includes(name)), ...raw.map((item) => ingredientName(shop, item.name).name)]);

  const boxes = edible(kitchen.items, now).filter((item) => isDish(shop, item))
    .map((item) => ({ item, ...dishNumbers(item, history, meals), slot: freeSlot(day, slot) })).filter(({ calories }) => calories > 0);

  const options = meals.filter((meal) => types.includes(meal.meal_type) && !boxesOfMeal(meal).length).map((meal) => {
    const ingredients = meal.ingredients.map(({ item }) => ingredientName(shop, item));
    const onMenu = day.menu[meal.meal_type]?.id === meal.id && !isReplaced(day.food_log, meal.meal_type);
    const isReady = onMenu && ready.includes(meal.meal_type);
    const missing = isReady ? [] : ingredients.filter(({ name }) => !names.has(name));
    const cost = missing.reduce((sum, { asNeeded }) => sum + (asNeeded ? SMALL_PART : 1), 0)
      + types.indexOf(meal.meal_type) * 2
      - (ingredients.some(({ name }) => soon.has(name)) ? 5 : 0) - (onMenu ? 4 : 0) - (isReady ? 5 : 0);
    return { meal, calories: meal.calories, slot: freeSlot(day, meal.meal_type), missing: [...new Set(missing.map(({ name }) => name))], missesFood: missing.some(({ asNeeded }) => !asNeeded), onMenu, isReady, cost };
  })
    // What was already eaten from the menu is not offered again. Dairy only when all of it is at home.
    .filter(({ meal, onMenu, missing }) => !(onMenu && isLogged(day, meal.meal_type)) && !(meal.tags.includes(ONLY_BY_CHOICE) && missing.length))
    .sort((a, b) => a.cost - b.cost || a.meal.name.localeCompare(b.meal.name, 'he'));

  const fitting = (list) => list.filter(({ calories }) => calories <= left);
  const home = [...fitting(boxes), ...fitting(options.filter(isAtHand))];
  const ideas = mixed(shuffled(fitting(options.filter((option) => !isAtHand(option)))), types);
  if (home.length + ideas.length) return { fits: true, home, ideas };
  return { fits: false, home: [], ideas: [...boxes, ...options].sort((a, b) => a.calories - b.calories).slice(0, 3) };
}

// Ready, on the menu of today, or missing only small things such as spices
const isAtHand = ({ isReady, onMenu, missesFood }) => isReady || onMenu || !missesFood;

const shuffled = (list) => list.map((option) => ({ option, order: Math.random() })).sort((a, b) => a.order - b.order).map(({ option }) => option);

// Two of the first type and then one of the second, so every group of three has both
function mixed(list, [first, second]) {
  const main = list.filter(({ meal }) => meal.meal_type === first);
  const other = list.filter(({ meal }) => meal.meal_type === second);
  const result = [];
  while (main.length || other.length) result.push(...main.splice(0, 2), ...other.splice(0, 1));
  return result;
}

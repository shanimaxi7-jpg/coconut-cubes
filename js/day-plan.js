// What to eat in the meals that are left today. Fixed rules, and no page code here:
// 1. A dish from the fridge comes before the menu, the one that ends first before the others.
//    A light dish, such as a soup, comes next to something with protein. So what was planned and left over is not forgotten.
// 2. Fresh food that has to be cooked soon brings a meal that uses it.
// 3. A kind of food that was already eaten today, and was not planned, does not come again: a shake in the morning, no shake later.
// 4. Otherwise the day changes only when its calories would go over the target.
import { DRINK, SLOTS, boxesOfMeal, coffeeRoom, dayTotals, isAutomatic, timeOn, timeText } from './calc.js';
import { kindName, kindsOf, namesOf } from './food-kinds.js';
import { groupOf, ingredientName } from './groceries.js';
import { freshness, goodUntil, isFrozen, shelf } from './kitchen.js';
import { endingGroceries, isUnsafe } from './keeping.js';
import { stockAt } from './stock.js';

// When each meal ends, and when a dish is about to be eaten in it
const ENDS = { breakfast: '11:00', lunch: '16:00', snack: '18:30', dinner: '24:00' };
const STARTS = { lunch: '12:30', dinner: '18:00' };
// Small differences, such as a cup of coffee, do not change the menu
const SMALL = 50;
const MEAT = 'בשר ודגים';
const FRESH = 'ירקות ופירות';

const isLogged = (day, slot) => day.food_log.some((entry) => entry.slot === slot && entry.source !== 'sweet');

// The next meal by the clock, or null when none is left
export const nextSlot = (day, now = new Date()) =>
  SLOTS.find(({ id }) => !isLogged(day, id) && timeText(now) < ENDS[id])?.id ?? null;

// ---- Dishes in the fridge ----

const AMOUNTS = /^(חצי|רבע|שני|שתי|שלושה|שלוש|ארבעה|ארבע|קצת|מעט|שאריות|נשאר|\d+)$/;
const words = (name) => name.replace(/[(),.]/g, ' ').split(/\s+/).filter((word) => word && !AMOUNTS.test(word));
// Without the ending of the plural, so one schnitzel is like two
const stem = (word) => (word.length > 4 ? word.replace(/(ים|ות|ה|יה)$/, '') : word);
const stems = (name) => words(name).map(stem);

const isProduct = (shop, name) => shop.products.some((product) => product.match.some((start) => name === start || name.startsWith(`${start} `)));

// Half a lemon is not something to eat as a portion
export function isFood(shop, item) {
  const name = words(item.name).join(' ');
  return !(isProduct(shop, name) && groupOf(shop, name) === FRESH);
}

// A boiled egg can be eaten, and it is not a meal. Cooked meat is.
export function isDish(shop, item) {
  if (item.kind !== 'cooked' || isFrozen(item)) return false;
  const name = words(item.name).join(' ');
  return !isProduct(shop, name) || groupOf(shop, name) === MEAT;
}

// A dish without numbers gets those of the most similar food: first what was logged before, then the meals.
// Returns { calories, protein, isRough }, and null when nothing is similar.
export function dishNumbers(item, history, meals) {
  if (Number.isFinite(item.calories)) return { calories: item.calories, protein: item.protein ?? 0, isRough: false };
  const wanted = stems(item.name);
  const closest = (list) => list.map((food) => ({ food, has: stems(food.name) }))
    .filter(({ food, has }) => food.calories > 0 && wanted.length && wanted.every((word) => has.includes(word)))
    .sort((a, b) => a.has.length - b.has.length)[0]?.food;
  const eaten = history.flatMap(({ food_log: log }) => log).filter(({ slot }) => slot !== DRINK.id).flatMap(({ items }) => items);
  const found = closest(eaten) ?? closest(meals.filter(({ meal_type: type }) => type === 'lunch' || type === 'dinner'));
  return found ? { calories: Math.round(found.calories), protein: Math.round(found.protein ?? 0), isRough: true } : null;
}

// ---- The plan ----

// What each change costs, against one for every calorie over the target. So a few calories do not cancel a meal.
const NO_MEAL = 40;
const OTHER_MEAL = 10;
const LIGHT_DINNER = 60;
// The same kind of food again: more than any other change
const REPEATS = 100;
// Another meal should have about as much protein
const LESS_PROTEIN = 1;
// A banana is not a dinner, and neither is a light soup
const SMALLEST_DINNER = 150;
const USES_FRESH = -15;
// A light dish from the fridge next to a meal, and the least protein in a snack that joins it
const WITH_SIDE = -60;
const SIDE_PROTEIN = 10;
const NOT_WITH_SIDE = new Set(['shake', 'yogurt', 'oats']);
// Half a lemon or an onion does not change a meal
const NOT_A_REASON = new Set(['לימונים', 'בצלים', 'שום']);

// ready: the slots with a meal that was already cooked yesterday. menu[slot].chosen: a meal that was chosen by hand.
// coffee: the drinks of the profile. Room for them is kept when the day changes.
// Returns, for each meal that was not logged yet: { type: 'menu' | 'fridge' | 'meal' | 'none', calories, protein, ... }.
// side: a light dish from the fridge that comes with it, { item, calories, protein }. The numbers of the option include it.
export function planDay({ day, meals, kitchen, shop, history, target, coffee = [], ready = [], now = new Date() }) {
  const eaten = dayTotals(day.food_log).calories;
  const drinks = dayTotals(day.food_log.filter(({ slot }) => slot === DRINK.id)).calories;
  const goal = target - coffeeRoom(coffee, day.food_log);
  const left = goal - eaten;
  const open = SLOTS.map(({ id }) => id).filter((id) => !isLogged(day, id) && day.menu[id]);
  const isAhead = (slot) => timeText(now) < ENDS[slot];
  const boxesFor = (slot) => boxesOfMeal(meals.find((meal) => meal.id === day.menu[slot].id));
  const isFixed = (slot) => day.menu[slot].chosen || boxesFor(slot).length > 0 || ready.includes(slot) || !isAhead(slot);

  // Dishes. A few spoons are not a meal.
  const kept = new Set(open.filter(isAhead).flatMap(boxesFor));
  const dishes = shelf(kitchen.items, ['cooked', 'thawed']).filter((item) => isDish(shop, item) && item.portions !== 0 && item.rest?.level !== 'little' && !kept.has(item.id));
  const plan = {};
  for (const slot of ['lunch', 'dinner']) {
    if (!open.includes(slot) || day.menu[slot].chosen || boxesFor(slot).length || !isAhead(slot)) continue;
    const eatenAt = new Date(Math.max(now, Date.parse(timeOn(day.date, STARTS[slot]))));
    const index = dishes.findIndex((item) => {
      if (goodUntil(item) <= eatenAt || (ready.includes(slot) && freshness(item, now) !== 'soon')) return false;
      const numbers = dishNumbers(item, history, meals) ?? day.menu[slot];
      return numbers.calories >= SMALLEST_DINNER && numbers.calories <= left - Object.values(plan).reduce((sum, { calories }) => sum + calories, 0);
    });
    if (index < 0) continue;
    const [item] = dishes.splice(index, 1);
    const { calories, protein, isRough = true } = dishNumbers(item, history, meals) ?? day.menu[slot];
    plan[slot] = { type: 'fridge', item, calories, protein, isRough };
  }

  // A dish that is too light to be a meal joins the first lunch or dinner that can still change, once a day
  const hadToday = (item) => day.food_log.some(({ items }) => items.some(({ box, name }) => box?.id === item.id || kindsOf(name).some((kind) => kindsOf(item.name).includes(kind))));
  const sideSlot = ['lunch', 'dinner'].find((slot) => open.includes(slot) && !isFixed(slot));
  const side = sideSlot && dishes.filter((item) => goodUntil(item) > new Date(Math.max(now, Date.parse(timeOn(day.date, STARTS[sideSlot])))) && !hadToday(item))
    .map((item) => ({ item, ...dishNumbers(item, history, meals) })).find(({ calories }) => calories > 0 && calories < SMALLEST_DINNER);
  const withSide = (option) => ({ ...option, side, calories: option.calories + side.calories, protein: option.protein + side.protein, isRough: Boolean(option.isRough || side.isRough) });
  const canJoin = (meal) => {
    const kinds = kindsOf(meal.name);
    return !kinds.some((kind) => NOT_WITH_SIDE.has(kind) || kindsOf(side.item.name).includes(kind)) && (meal.meal_type !== 'snack' || meal.protein >= SIDE_PROTEIN);
  };
  if (side && plan[sideSlot] && Object.values(plan).reduce((sum, { calories }) => sum + calories, side.calories) <= left) plan[sideSlot] = withSide(plan[sideSlot]);

  // Everything else: the menu, or another meal instead of it
  const rest = open.filter((slot) => !plan[slot]);
  const stock = stockAt({ kitchen, history, meals, shop, now: day.date });
  const ending = endingGroceries(shop, kitchen, stock, now);
  const unsafe = ending.filter(isUnsafe).map(({ name }) => name);
  const names = new Set(['מים', ...stock.map((row) => row.name).filter((name) => !unsafe.includes(name)), ...kitchen.items.filter((item) => !isFrozen(item) && freshness(item, now) !== 'over').map((item) => ingredientName(shop, item.name).name)]);
  const fresh = new Map(kitchen.items.filter((item) => !isFrozen(item) && freshness(item, now) === 'soon' && !isDish(shop, item))
    .map((item) => [ingredientName(shop, item.name).name, item]).filter(([name]) => !NOT_A_REASON.has(name)));
  // One grocery that ends within a day. More of them would turn the whole menu around.
  const [first] = ending.filter(({ name, keep }) => keep.state === 'soon' && keep.hours <= 24 && !NOT_A_REASON.has(name));
  if (first && !fresh.size) fresh.set(first.name, first);
  const ingredientsOf = (id) => (meals.find((meal) => meal.id === id)?.ingredients ?? []).map(({ item }) => ingredientName(shop, item));
  const onMenu = new Set(open.map((slot) => day.menu[slot].id));

  // What came from the menu as planned is not a surprise, so it changes nothing
  const eatenKinds = new Set(namesOf(day.food_log.filter(({ source, slot }) => source !== 'menu' || day.menu[slot]?.chosen)).flatMap(kindsOf));
  const fridgeKinds = Object.values(plan).flatMap(({ item }) => kindsOf(item.name));
  const repeated = (name) => kindsOf(name).find((kind) => eatenKinds.has(kind));

  // A meal whose time has passed was probably skipped, so its calories are not kept for it
  const optionsFor = (slot) => {
    const planned = { type: 'menu', ...day.menu[slot], cost: repeated(day.menu[slot].name) ? REPEATS : 0, counted: isAhead(slot) ? day.menu[slot].calories : 0, uses: ingredientsOf(day.menu[slot].id).map(({ name }) => name).filter((name) => fresh.has(name)) };
    if (isFixed(slot)) return [planned];
    const other = (list, cost) => list.filter((meal) => !onMenu.has(meal.id) && isAutomatic(meal)).map((meal) => {
      const parts = ingredientsOf(meal.id);
      const missing = parts.filter(({ name, asNeeded }) => !asNeeded && !names.has(name)).length;
      return { type: 'meal', meal, isAtHome: !missing, calories: meal.calories, protein: meal.protein, cost: cost + missing + (repeated(meal.name) ? REPEATS : 0) + Math.max(0, day.menu[slot].protein - meal.protein) * LESS_PROTEIN, uses: missing ? [] : parts.map(({ name }) => name).filter((name) => fresh.has(name)) };
    });
    const all = [
      planned, ...other(meals.filter((meal) => meal.meal_type === slot), OTHER_MEAL),
      ...(slot === 'dinner' ? other(meals.filter((meal) => meal.meal_type === 'snack' && meal.calories >= SMALLEST_DINNER), LIGHT_DINNER) : []),
      ...(slot === 'snack' ? [{ type: 'none', calories: 0, protein: 0, cost: NO_MEAL, uses: [] }] : []),
    ];
    if (!side || slot !== sideSlot) return all;
    // Only with a meal that needs no shopping
    const joined = all.map((option) => ({ ...option, type: 'meal', meal: option.meal ?? meals.find(({ id }) => id === option.id) }))
      .filter(({ meal, isAtHome }) => meal && isAtHome !== false && canJoin(meal))
      .map(({ counted, ...option }) => ({ ...withSide(option), cost: option.cost + WITH_SIDE }));
    return [...all, ...joined];
  };

  const used = Object.values(plan).reduce((sum, { calories }) => sum + calories, 0);
  const hasDish = Object.keys(plan).length > 0;
  const isAsPlanned = !day.food_log.some(({ source, slot }) => slot !== DRINK.id && source !== 'menu');
  // Without a dish from the fridge, drinks alone or a few calories more leave the menu as it is
  const limit = isAsPlanned && !hasDish ? target + drinks : goal + (hasDish ? 0 : SMALL);
  const pairs = (list) => {
    const kinds = [...fridgeKinds, ...list.flatMap((option) => kindsOf(option.meal?.name ?? option.name ?? ''))];
    return kinds.length - new Set(kinds).size;
  };
  const options = rest.map(optionsFor);
  const plannedPairs = pairs(options.map(([planned]) => planned));
  let best = null;
  const visit = (index, picked, calories, cost) => {
    if (index === rest.length) {
      const total = eaten + used + calories;
      const uses = new Set(picked.flatMap((option) => option.uses));
      // What comes from the fridge as an addition never takes the day over the target
      const over = picked.some((option) => option.side) ? Math.max(0, total - goal) * 5 : Math.max(0, total - limit);
      const changed = picked.some(({ type }) => type !== 'menu');
      // A new meal is not of a kind that the rest of the day has
      const twice = changed ? Math.max(0, pairs(picked) - plannedPairs) : 0;
      // With a side at hand every plan is measured by the calories that are left, or an evening with many of them keeps the menu as it is
      const score = cost + twice * REPEATS + uses.size * USES_FRESH + over + (changed || side ? Math.max(0, goal - total, total - goal) * 0.1 : 0);
      if (!best || score < best.score) best = { score, picked: [...picked] };
      return;
    }
    for (const option of options[index]) {
      picked.push(option);
      visit(index + 1, picked, calories + (option.counted ?? option.calories), cost + option.cost);
      picked.pop();
    }
  };
  visit(0, [], 0, 0);

  rest.forEach((slot, index) => {
    const { cost, counted, uses, isAtHome, ...option } = best.picked[index];
    // The fresh food is the reason only when the meal was changed for it
    const wasUsing = options[index][0].uses.length > 0;
    const kind = option.type !== 'menu' && repeated(day.menu[slot].name);
    plan[slot] = { ...option, repeats: kind ? kindName(kind) : null, forFresh: option.type === 'meal' && uses.length && !wasUsing ? fresh.get(uses[0]) : null };
  });
  return plan;
}

// All calculations. Nothing here touches the page or the network.

export const SLOTS = [
  { id: 'breakfast', name: 'בוקר' },
  { id: 'lunch', name: 'צהריים' },
  { id: 'snack', name: 'ביניים' },
  { id: 'dinner', name: 'ערב' },
];
// Body measurements in centimetres
export const MEASURES = [
  { id: 'navel', name: 'פופיק' },
  { id: 'hips', name: 'אגן' },
];
export const DAY_LETTERS = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'];
export const DAY_NAMES = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];

// ---- Dates: "YYYY-MM-DD" strings, and the day changes at midnight in Israel ----

export const today = (now = new Date()) => now.toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
export const addDays = (iso, count) => new Date(Date.parse(iso) + count * 86400000).toISOString().slice(0, 10);
export const weekday = (iso) => new Date(iso).getUTCDay();
export const weekStart = (iso) => addDays(iso, -weekday(iso));
// The days of a week, without days before the plan began
export const planDays = (start, planStart) =>
  Array.from({ length: 7 }, (_, index) => addDays(start, index)).filter((date) => !planStart || date >= planStart);
export const daysBetween = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / 86400000);
export const shortDate = (iso) => `${Number(iso.slice(8))}.${Number(iso.slice(5, 7))}`;

export const round1 = (value) => Math.round(value * 10) / 10;

// ---- Food ----

export function sumItems(items) {
  return items.reduce((total, item) => ({
    calories: total.calories + (Number(item.calories) || 0),
    protein: total.protein + (Number(item.protein) || 0),
  }), { calories: 0, protein: 0 });
}

// Food that was written, photographed or approved in the chat replaces the suggestion of the menu.
// Something sweet from its own button is an addition, so it replaces nothing.
// A meal that was skipped has an entry without food, so its suggestion is out as well.
const replacesMenu = (entry) => entry.source === 'skipped' || (entry.items.length > 0 && entry.source !== 'menu' && entry.source !== 'sweet');
export const isSkipped = (foodLog, slot) => foodLog.some((entry) => entry.slot === slot && entry.source === 'skipped');
export const isReplaced = (foodLog, slot) => foodLog.some((entry) => entry.slot === slot && replacesMenu(entry));

// What was really eaten: the suggestion and its replacement never count together
export const eatenEntries = (foodLog) => foodLog.filter((entry) => entry.source !== 'menu' || !isReplaced(foodLog, entry.slot));

// Adds an entry, and takes the tick of the suggestion off if the entry replaces it.
// Food that was eaten after all cancels the skipping.
export function addEntry(foodLog, entry) {
  const free_meal = foodLog.some((item) => item.slot === entry.slot && item.free_meal);
  const kept = entry.source === 'sweet' ? foodLog : foodLog.filter((item) => item.slot !== entry.slot || item.source !== 'skipped');
  return eatenEntries([...kept, { ...entry, free_meal }]);
}

// The free meal is kept in the log and is not counted
export const dayTotals = (foodLog) => sumItems(eatenEntries(foodLog).filter((entry) => !entry.free_meal).flatMap((entry) => entry.items));

export function progress(eaten, target) {
  const left = Math.round(target - eaten);
  return {
    percent: target > 0 ? Math.min(100, Math.round((eaten / target) * 100)) : 0,
    left,
    over: left < 0,
  };
}

// ---- Goals ----

export const goalsFromStart = (startWeight, lossGoal, proteinPerKg) => ({
  target_weight: round1(startWeight - lossGoal),
  protein_target: Math.round(startWeight * proteinPerKg),
});

// A goal follows the starting weight only while it still equals the calculated value
export function goalsAfterStartChange(profile, newStart) {
  const before = goalsFromStart(profile.start_weight, profile.loss_goal, profile.protein_per_kg);
  const after = goalsFromStart(newStart, profile.loss_goal, profile.protein_per_kg);
  return {
    target_weight: profile.target_weight === before.target_weight ? after.target_weight : profile.target_weight,
    protein_target: profile.protein_target === before.protein_target ? after.protein_target : profile.protein_target,
  };
}

export function weightProgress(profile, currentWeight) {
  const total = round1(profile.start_weight - profile.target_weight);
  const lost = round1(profile.start_weight - currentWeight);
  return { total, lost, percent: total > 0 ? Math.max(0, Math.min(100, Math.round((lost / total) * 100))) : 0 };
}

// ---- Weekly menu ----

const CALORIE_RANGE = 100;

// Picks one meal of each type for every day. The daily sum stays within 100 calories of the
// target. Inside that range it prefers meals that were not used this week or last week, and
// then a day that is closer to the protein target. The best of several tries is kept, because
// the last days of a week get only the meals that are left.
export function buildWeek(meals, targets, previousWeek = []) {
  const proteinById = new Map(meals.map((meal) => [meal.id, meal.protein]));
  const shortage = (week) => week.reduce((sum, day) => {
    const protein = Object.values(day).reduce((total, id) => total + proteinById.get(id), 0);
    return sum + Math.max(0, targets.protein - protein) ** 2;
  }, 0);
  const tries = Array.from({ length: 12 }, () => tryWeek(meals, targets, previousWeek)).filter(Boolean);
  return tries.sort((a, b) => shortage(a) - shortage(b))[0] ?? null;
}

function tryWeek(meals, targets, previousWeek) {
  const byType = SLOTS.map((slot) => meals.filter((meal) => meal.meal_type === slot.id));
  if (byType.some((list) => list.length === 0)) return null;
  const lastWeekIds = new Set(previousWeek.flatMap((day) => Object.values(day)));
  const used = new Map();
  const mealCost = (meal) => (used.get(meal.id) ?? 0) * 100 + (lastWeekIds.has(meal.id) ? 30 : 0) + Math.random() * 10;

  return Array.from({ length: 7 }, () => {
    const options = byType.map((list) => list.map((meal) => ({ meal, cost: mealCost(meal) })));
    let best = null;
    for (const a of options[0]) for (const b of options[1]) for (const c of options[2]) for (const d of options[3]) {
      const pick = [a, b, c, d];
      const calories = pick.reduce((sum, option) => sum + option.meal.calories, 0);
      const protein = pick.reduce((sum, option) => sum + option.meal.protein, 0);
      const gap = Math.abs(calories - targets.calories);
      const cost = pick.reduce((sum, option) => sum + option.cost, 0)
        + Math.max(0, targets.protein - protein) * 0.5
        + (gap > CALORIE_RANGE ? 10000 + gap * 100 : 0);
      if (!best || cost < best.cost) best = { cost, pick };
    }
    for (const { meal } of best.pick) used.set(meal.id, (used.get(meal.id) ?? 0) + 1);
    return Object.fromEntries(SLOTS.map((slot, index) => [slot.id, best.pick[index].meal.id]));
  });
}

// Dairy is offered only when a meal is replaced. It never enters a weekly menu by itself.
const ONLY_BY_CHOICE = 'חלבי';

// Two weeks are always ready. The previous week stays only for comparison.
export function planWeeks(menuPlan, meals, targets, date) {
  const current = weekStart(date);
  const plan = {};
  for (const start of [addDays(current, -7), current, addDays(current, 7)]) {
    if (menuPlan[start]) plan[start] = menuPlan[start];
    else if (start >= current) {
      const week = buildWeek(meals.filter((meal) => !meal.tags.includes(ONLY_BY_CHOICE)), targets, plan[addDays(start, -7)]);
      if (week) plan[start] = week;
    }
  }
  return plan;
}

// Name and numbers are copied into the day, so a later change to a meal does not change the past
export function menuForDate(menuPlan, meals, date) {
  const ids = menuPlan[weekStart(date)]?.[weekday(date)];
  if (!ids) return {};
  const menu = {};
  for (const slot of SLOTS) {
    const meal = meals.find((item) => item.id === ids[slot.id]);
    if (meal) menu[slot.id] = { id: meal.id, name: meal.name, calories: meal.calories, protein: meal.protein };
  }
  return menu;
}

// ---- Replacing a meal ----

const SIMILAR_CALORIES = 50;

export const matchesFilters = (meal, filters) => filters.every((filter) => meal.tags.includes(filter));

// Other meals of the same type, up to 50 calories apart. Meals that are not in the week come first.
export function findReplacements(meals, current, slot, filters, weekIds) {
  const inWeek = (meal) => Number(weekIds.includes(meal.id));
  return meals.filter((meal) => meal.meal_type === slot && meal.id !== current.id
    && Math.abs(meal.calories - current.calories) <= SIMILAR_CALORIES && matchesFilters(meal, filters))
    .sort((a, b) => inWeek(a) - inWeek(b) || a.name.localeCompare(b.name, 'he'));
}

// Something sweet from the meal bank: one that fits, or the lightest one when none does
export function sweetFromBank(meals, caloriesLeft) {
  const sweets = meals.filter((meal) => meal.meal_type === 'snack' && meal.tags.includes('מתוק') && !meal.tags.includes(ONLY_BY_CHOICE)).sort((a, b) => a.calories - b.calories);
  const fitting = sweets.filter((meal) => meal.calories <= caloriesLeft);
  return fitting[Math.floor(Math.random() * fitting.length)] ?? sweets[0] ?? null;
}

// ---- Shopping list ----

// About how many grams there are in one of each. A piece of a product comes from its own rule.
const UNIT_GRAMS = { גרם: 1, 'מ"ל': 1, כפית: 5, כף: 15, פרוסה: 35 };
const LIQUID = 'מ"ל';

const plainName = (item) => item.replace(/\(.*?\)/g, '').split(',')[0].replace(/\s+/g, ' ').trim();

// The rule with the longest name that the ingredient begins with, so potatoes are not apples
function findProduct(products, name) {
  let best = null;
  for (const product of products) {
    for (const start of product.match) {
      if ((name === start || name.startsWith(`${start} `)) && start.length > (best?.length ?? 0)) best = { product, length: start.length };
    }
  }
  return best?.product;
}

const upTo = (value, step) => Math.ceil(round1(value) / step) * step;
const kilos = (value, big, small) => (value >= 1000 ? `${round1(upTo(value, 100) / 1000)} ${big}` : `${value} ${small}`);

// What to buy: { amount } to compare with a tick, and { text }
function toBuy({ product, grams, liquid, others }) {
  if (product?.asNeeded) return { amount: 1, text: '' };
  const parts = [];
  if (product?.piece) {
    // A little more than a whole number does not need another one
    const count = Math.max(1, Math.ceil(grams / product.piece - 0.15));
    parts.push(count === 1 && product.one ? product.one : [count, product.many].filter(Boolean).join(' '));
    return { amount: count, text: parts[0] };
  }
  const weight = upTo(grams, grams < 50 ? 10 : 50);
  if (weight) parts.push(liquid ? kilos(weight, 'ליטר', 'מ"ל') : kilos(weight, 'ק"ג', 'גרם'));
  for (const [unit, count] of others) parts.push(unit === 'יחידה' ? String(Math.ceil(count)) : `${round1(count)} ${unit}`);
  return { amount: round1(weight + [...others.values()].reduce((sum, count) => sum + count, 0)), text: parts.join(' ועוד ') };
}

// menus: the menus of the coming days. products: how things are sold, from data/shopping.json.
// Every ingredient is one line, also when the meals use different units or wordings.
export function shoppingList(menus, meals, products) {
  const items = new Map();
  for (const menu of menus) {
    for (const { id } of Object.values(menu)) {
      for (const { item, amount, unit } of meals.find((meal) => meal.id === id)?.ingredients ?? []) {
        const plain = plainName(item);
        const product = findProduct(products, plain);
        const key = product?.name ?? plain;
        const line = items.get(key) ?? { product, grams: 0, liquid: false, others: new Map() };
        const unitGrams = UNIT_GRAMS[unit] ?? product?.piece;
        if (unitGrams) line.grams += Number(amount) * unitGrams;
        else line.others.set(unit, (line.others.get(unit) ?? 0) + Number(amount));
        if (unit === LIQUID) line.liquid = true;
        items.set(key, line);
      }
    }
  }
  return [...items].map(([key, line]) => ({ key, ...toBuy(line) })).sort((a, b) => a.key.localeCompare(b.key, 'he'));
}

// checked: rows of { key, amount, date }. A tick holds for a week, and only while the amount did not grow.
export const isBought = (line, checked, now) =>
  checked.some((row) => row.key === line.key && row.amount >= line.amount && daysBetween(row.date, now) < 7);

// ---- Workouts ----

// history: rows of { date, workout }, newest first
export function lastPerformance(history, exerciseId, beforeDate) {
  for (const row of history) {
    if (row.date >= beforeDate) continue;
    const found = row.workout?.exercises?.find((exercise) => exercise.exercise_id === exerciseId && exercise.done);
    if (found) return found;
  }
  return null;
}

// The strength workouts take turns over the strength days, and the turn continues from week to week.
// rotation: { start: a Sunday, workouts: [{ title, exercises }] }
function strengthTurn({ days, rotation }, date) {
  const isStrength = (day) => day.type === 'strength';
  const weeks = daysBetween(rotation.start, weekStart(date)) / 7;
  const turn = weeks * days.filter(isStrength).length + days.slice(0, weekday(date)).filter(isStrength).length;
  const count = rotation.workouts.length;
  return rotation.workouts[((turn % count) + count) % count];
}

// A new workout starts from the numbers of the last time
export function workoutForDate(workoutPlan, history, date) {
  const day = workoutPlan.days?.[weekday(date)];
  if (!day) return null;
  const plan = day.type === 'strength' && workoutPlan.rotation ? { ...day, ...strengthTurn(workoutPlan, date) } : day;
  return {
    type: plan.type,
    title: plan.title,
    extra: plan.extra ?? null,
    extra_done: false,
    exercises: (plan.exercises ?? []).map((exercise) => {
      const last = lastPerformance(history, exercise.exercise_id, date);
      return {
        exercise_id: exercise.exercise_id,
        sets: last?.sets ?? exercise.sets,
        reps: last?.reps ?? exercise.reps,
        weight: last?.weight ?? null,
        done: false,
        moved_from: null,
        ...(exercise.optional && { optional: true }),
        ...(exercise.note && { note: exercise.note }),
      };
    }),
    walk: plan.walk ? { minutes: plan.walk.minutes ?? null, speed: null, incline: plan.walk.incline ?? null, calories: null, done: false } : null,
    yoga: plan.yoga ? { done: false } : null,
  };
}

// ---- Physiotherapy: day.physio is { exercise id: { sets, reps, done } } ----

export function lastPhysio(history, id, beforeDate) {
  return history.find((row) => row.date < beforeDate && row.physio?.[id]?.done)?.physio[id] ?? null;
}

export const physioDone = (row, physio) => Boolean(physio) && physio.exercises.every(({ id }) => row.physio?.[id]?.done);

export const weekPhysio = (rows, start, physio) =>
  rows.filter((row) => row.date >= start && row.date <= addDays(start, 6) && physioDone(row, physio)).length;

// Anything that was already done on a day, also only part of it
export const didSomething = (workout) => Boolean(workout?.exercises?.some((exercise) => exercise.done) || workout?.walk?.done || workout?.yoga?.done || workout?.extra_done);

// Optional exercises, and exercises that were moved to another day, do not count
export function workoutDone(workout) {
  if (!workout?.type) return false;
  const exercises = (workout.exercises ?? []).filter((exercise) => !exercise.moved_to && !exercise.optional);
  if (!exercises.every((exercise) => exercise.done)) return false;
  return workout.type === 'strength' ? exercises.length > 0 : Boolean(workout.walk?.done || workout.yoga?.done);
}

// ---- Weekly summary, Sunday to Saturday ----

// rows: { date, weight, workout, food_log }, newest first. Today is left out of the average until it ends.
// Food and workouts count only from the day the plan began. A weigh-in always counts.
export function weekSummary(rows, start, now, workoutPlan, planStart = null) {
  const end = addDays(start, 6);
  const week = rows.filter((row) => row.date >= start && row.date <= end);
  const inPlan = week.filter((row) => !planStart || row.date >= planStart);
  const logged = inPlan.filter((row) => row.date < now && row.food_log.some((entry) => !entry.free_meal && entry.items.length));
  const total = logged.reduce((sum, row) => sum + dayTotals(row.food_log).calories, 0);
  const weighed = week.filter((row) => row.weight !== null);
  const before = rows.find((row) => row.date < start && row.weight !== null) ?? (weighed.length > 1 ? weighed.at(-1) : null);
  return {
    workouts: inPlan.filter((row) => workoutDone(row.workout)).length,
    plannedWorkouts: planDays(start, planStart).filter((date) => (workoutPlan.days?.[weekday(date)]?.type ?? 'rest') !== 'rest').length,
    loggedDays: logged.length,
    averageCalories: logged.length ? Math.round(total / logged.length) : null,
    weighed: weighed.length > 0,
    weightChange: weighed.length && before ? round1(weighed[0].weight - before.weight) : null,
    freeMeal: inPlan.some((row) => row.food_log.some((entry) => entry.free_meal)),
  };
}

// The first weigh-in that reached the target, or null
export const goalReachedOn = (points, target) => points.find((point) => point.weight <= target)?.date ?? null;

// ---- Measurements ----

// All the values of one measurement, oldest first. history is newest first.
export const measurePoints = (history, id) => history
  .filter((row) => Number.isFinite(row.measurements?.[id]))
  .map((row) => ({ date: row.date, value: row.measurements[id] })).reverse();

// ---- Chart of the weight or of a measurement ----

// points: { date, value }. Without a target, target is null. Places the points in a width x height box. Dates run from left to right, as in the design.
export function chartGeometry(points, target, { width, height, left, right, top, bottom }) {
  const values = [...points.map((point) => point.value), ...(target === null ? [] : [target])];
  let low = Math.floor(Math.min(...values) - 0.5);
  let high = Math.ceil(Math.max(...values) + 0.5);
  const step = Math.max(1, Math.ceil((high - low) / 5));
  high = low + Math.ceil((high - low) / step) * step;
  const first = points[0].date;
  const span = daysBetween(first, points.at(-1).date);
  const x = (date) => (span === 0 ? (left + width - right) / 2 : left + (daysBetween(first, date) / span) * (width - left - right));
  const y = (value) => top + ((high - value) / (high - low)) * (height - top - bottom);
  const ticks = [];
  for (let value = low; value <= high; value += step) ticks.push({ value, y: y(value) });
  return { points: points.map((point) => ({ ...point, x: x(point.date), y: y(point.value) })), targetY: target === null ? null : y(target), ticks };
}

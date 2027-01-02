// All calculations. Nothing here touches the page or the network.
import { targetOf } from './coach.js';

export const SLOTS = [
  { id: 'breakfast', name: 'בוקר' },
  { id: 'lunch', name: 'צהריים' },
  { id: 'snack', name: 'ביניים' },
  { id: 'dinner', name: 'ערב' },
];
// A meal beyond the usual four. Each entry in this slot is a meal of its own, and the menu never fills it.
export const EXTRA = { id: 'extra', name: 'ארוחה נוספת' };
// Eaten late, also after midnight: it belongs to the day that is ending
export const NIGHT = { id: 'night', name: 'לילה' };
// Drinks count in the day, but a day with only drinks is not a day with logged food
export const DRINK = { id: 'drink', name: 'שתייה' };
export const slotName = (id) => [...SLOTS, EXTRA, NIGHT, DRINK].find((slot) => slot.id === id)?.name ?? '';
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

// ---- Times: saved in UTC, shown and typed as "HH:MM" in Israel ----

export const timeText = (time) => new Date(time).toLocaleTimeString('en-GB', { timeZone: 'Asia/Jerusalem', hour: '2-digit', minute: '2-digit' });

export function timeOn(date, text) {
  const typed = Date.parse(`${date}T${text}:00Z`);
  const offset = (time) => Date.parse(`${new Date(time).toLocaleString('sv-SE', { timeZone: 'Asia/Jerusalem' }).replace(' ', 'T')}Z`) - time;
  return new Date(typed - offset(typed - offset(typed))).toISOString();
}

// Until this hour a night meal belongs to the day before
const NIGHT_ENDS = '05:00';
export const isLateNight = (text) => text < NIGHT_ENDS;

// The two days that a meal after midnight can belong to: the one that is ending, and the one that began.
// date is the day of the meal, and time is when it was eaten.
export const nightDays = (date, time) => {
  const eatenOn = isLateNight(timeText(time)) ? today(new Date(time)) : addDays(date, 1);
  return [addDays(eatenOn, -1), eatenOn];
};

export const byTime = (a, b) => Date.parse(a.time) - Date.parse(b.time);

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

// Food that counts was logged
export const hasFood = (foodLog) => foodLog.some((entry) => !entry.free_meal && entry.items.length > 0 && entry.slot !== DRINK.id);

// ---- Cups: one entry for each drink, with the numbers of every cup ----

const cupEntry = (foodLog, drinkId) => foodLog.find((entry) => entry.cups && entry.drink === drinkId);
// A cup that was half a cup has part: 0.5, and its numbers are already of the half
export const countCups = (cups) => cups.reduce((sum, { part = 1 }) => sum + part, 0);
export const cupsOf = (foodLog, drinkId) => countCups(cupEntry(foodLog, drinkId)?.cups ?? []);
// Kept left to right, so 1½ is not turned around inside Hebrew
export const cupsNumber = (count) => (count % 1 ? `\u2066${Math.floor(count) || ''}½\u2069` : String(count));
export const cupsText = (count) => ({ 0.5: 'חצי כוס', 1: 'כוס אחת', 1.5: 'כוס וחצי' }[count] ?? `${count} כוסות`);

const roundItem = ({ calories, protein }) => ({ calories: Math.round(calories), protein: Math.round(protein) });
const withCups = (entry, cups) => ({
  ...entry, cups,
  items: [{ name: entry.items[0].name, amount: cupsText(countCups(cups)), ...roundItem(sumItems(cups)) }],
});

// part: 1, or 0.5 for half a cup
export function addCup(foodLog, { id, name, calories, protein }, part = 1) {
  const cup = part === 1 ? { calories, protein } : { calories: calories * part, protein: protein * part, part };
  const entry = cupEntry(foodLog, id);
  const time = new Date().toISOString();
  if (entry) return foodLog.map((other) => (other === entry ? { ...withCups(entry, [...entry.cups, cup]), time } : other));
  return [...foodLog, withCups({ id: crypto.randomUUID(), slot: DRINK.id, drink: id, source: 'drink', place: 'home', estimated: true, free_meal: false, photo_path: null, time, items: [{ name }] }, [cup])];
}

// Room for the coffee of every day inside the target: three cups of the first drink in the list
const COFFEE_CUPS = 3;
export const coffeeReserve = (drinks) => Math.round((drinks?.[0]?.calories ?? 0) * COFFEE_CUPS);
// What was already drunk comes out of it, and it is never counted on top of it
export const coffeeRoom = (drinks, foodLog) =>
  Math.max(0, coffeeReserve(drinks) - Math.round(dayTotals(foodLog.filter(({ slot }) => slot === DRINK.id)).calories));

export function removeCup(foodLog, drinkId) {
  const entry = cupEntry(foodLog, drinkId);
  if (!entry) return foodLog;
  if (entry.cups.length === 1) return foodLog.filter((other) => other !== entry);
  return foodLog.map((other) => (other === entry ? withCups(entry, entry.cups.slice(0, -1)) : other));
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

// A day never goes over the target. It aims at the 50 calories below it, and not lower than 100 below it.
const CLOSE_BELOW = 50;
const LOWEST_BELOW = 100;

// Picks one meal of each type for every day. The daily sum comes up to the calorie
// target and not over it. Inside that range it prefers meals that were not used this week or last week, and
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

  const week = [];
  for (let day = 0; day < 7; day += 1) {
    const secondDay = day > 0 && day % 2 === 0;
    const options = byType.map((list, index) => {
      const { id } = SLOTS[index];
      const before = secondDay && TWO_DAY_SLOTS.includes(id) && list.find((meal) => meal.id === week[day - 1][id]);
      if (before && lastsTwoDays(before)) return [{ meal: before, cost: 0 }];
      // Meals that last are kept for the first of two days
      const wrongDay = (meal) => TWO_DAY_SLOTS.includes(id) && lastsTwoDays(meal) !== (day % 2 === 1);
      return list.map((meal) => ({ meal, cost: mealCost(meal) + (wrongDay(meal) ? 50 : 0) }));
    });
    let best = null;
    for (const a of options[0]) for (const b of options[1]) for (const c of options[2]) for (const d of options[3]) {
      const pick = [a, b, c, d];
      const calories = pick.reduce((sum, option) => sum + option.meal.calories, 0);
      const protein = pick.reduce((sum, option) => sum + option.meal.protein, 0);
      const below = targets.calories - calories;
      const cost = pick.reduce((sum, option) => sum + option.cost, 0)
        + Math.max(0, targets.protein - protein) * 0.5
        + Math.max(0, below - CLOSE_BELOW)
        + (below < 0 || below > LOWEST_BELOW ? 10000 + Math.abs(below) * 100 : 0);
      if (!best || cost < best.cost) best = { cost, pick };
    }
    for (const { meal } of best.pick) used.set(meal.id, (used.get(meal.id) ?? 0) + 1);
    week.push(Object.fromEntries(SLOTS.map((slot, index) => [slot.id, best.pick[index].meal.id])));
  }
  return week;
}

// ---- Cooking once for two days: Monday and Tuesday, Wednesday and Thursday, Friday and Saturday ----

const TWO_DAY_SLOTS = ['lunch', 'dinner'];
const lastsTwoDays = (meal) => Boolean(meal?.tags.includes('ליומיים'));

const sameMeal = (first, second, slot, meals) => TWO_DAY_SLOTS.includes(slot) && Boolean(first.menu[slot])
  && first.menu[slot].id === second.menu[slot]?.id && lastsTwoDays(meals.find((meal) => meal.id === first.menu[slot].id));
const tickedMenu = (day, slot) => day.food_log.some((entry) => entry.slot === slot && entry.source === 'menu');

// The meal of this day was cooked the day before. When that day has passed, only if it was really eaten.
export const isReadyFrom = (before, day, slot, meals, now) => sameMeal(before, day, slot, meals)
  && !isReplaced(before.food_log, slot) && (before.date >= now || tickedMenu(before, slot));
// It was already cooked, so there is nothing left to buy for it
export const isCookedAlready = (before, day, slot, meals) => sameMeal(before, day, slot, meals) && !isReplaced(before.food_log, slot) && tickedMenu(before, slot);
export const isForTomorrow = (day, after, slot, meals) => sameMeal(day, after, slot, meals) && !isReplaced(after.food_log, slot);

// Dairy is offered only when a meal is replaced. It never enters a weekly menu by itself.
export const ONLY_BY_CHOICE = 'חלבי';
// A meal that was put together from dishes in the fridge has their ids: { item, amount, unit, box, calories, protein }.
// It belongs to one day, so it is never offered for another one.
export const boxesOfMeal = (meal) => (meal?.ingredients ?? []).map(({ box }) => box).filter(Boolean);
export const isAutomatic = (meal) => !meal.tags.includes(ONLY_BY_CHOICE) && !boxesOfMeal(meal).length;

// Two weeks are always ready. The previous week stays only for comparison.
export function planWeeks(menuPlan, meals, targets, date) {
  const current = weekStart(date);
  const plan = {};
  for (const start of [addDays(current, -7), current, addDays(current, 7)]) {
    if (menuPlan[start]) plan[start] = menuPlan[start];
    else if (start >= current) {
      const week = buildWeek(meals.filter(isAutomatic), targets, plan[addDays(start, -7)]);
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
export function findReplacements(meals, current, slot, filters, weekIds, range = SIMILAR_CALORIES) {
  const inWeek = (meal) => Number(weekIds.includes(meal.id));
  return meals.filter((meal) => meal.meal_type === slot && meal.id !== current.id && !boxesOfMeal(meal).length
    && Math.abs(meal.calories - current.calories) <= range && matchesFilters(meal, filters))
    .sort((a, b) => inWeek(a) - inWeek(b) || a.name.localeCompare(b.name, 'he'));
}

// Something sweet from the meal bank: one that fits, or the lightest one when none does
export function sweetFromBank(meals, caloriesLeft) {
  const sweets = meals.filter((meal) => meal.meal_type === 'snack' && meal.tags.includes('מתוק') && !meal.tags.includes(ONLY_BY_CHOICE)).sort((a, b) => a.calories - b.calories);
  const fitting = sweets.filter((meal) => meal.calories <= caloriesLeft);
  return fitting[Math.floor(Math.random() * fitting.length)] ?? sweets[0] ?? null;
}

// ---- Workouts ----

// The strength workouts take turns over the strength days, and the turn continues from week to week.
// rotation: { start: a Sunday, workouts: [{ title, exercises }] }
function strengthTurn({ days, rotation }, date) {
  const isStrength = (day) => day.type === 'strength';
  const weeks = daysBetween(rotation.start, weekStart(date)) / 7;
  const turn = weeks * days.filter(isStrength).length + days.slice(0, weekday(date)).filter(isStrength).length;
  const count = rotation.workouts.length;
  return rotation.workouts[((turn % count) + count) % count];
}

// The weight stays empty until it is done: until then the coach suggests one (js/coach.js)
export function workoutForDate(workoutPlan, date) {
  const day = workoutPlan.days?.[weekday(date)];
  if (!day) return null;
  return workoutOfPlan(workoutPlan, day.type === 'strength' && workoutPlan.rotation ? { ...day, ...strengthTurn(workoutPlan, date) } : day);
}

export function workoutOfPlan(workoutPlan, plan) {
  return {
    type: plan.type,
    title: plan.title,
    extra: plan.extra ?? null,
    extra_done: false,
    exercises: (plan.exercises ?? []).map((exercise) => {
      const target = targetOf(workoutPlan, exercise);
      return {
        exercise_id: exercise.exercise_id,
        ...target,
        target,
        weight: null,
        done: false,
        moved_from: null,
        ...(exercise.name && { name: exercise.name }),
        ...(exercise.optional && { optional: true }),
        ...(exercise.note && { note: exercise.note }),
      };
    }),
    walk: plan.walk ? { planned: plan.walk.minutes ?? null, minutes: plan.walk.minutes ?? null, speed: null, incline: plan.walk.incline ?? null, calories: null, done: false } : null,
    yoga: plan.yoga ? { done: false } : null,
    ...(plan.others && { others: plan.others.map((other) => ({ ...other, done: false })) }),
  };
}

// The walking minutes that are left to make up this week, from Sunday. Longer walks, and minutes that
// were made up on any day, reduce it. A walk that is still ahead is not missing.
export function walkMinutesLeft(history, workoutPlan, now, planStart = null) {
  let left = 0;
  for (const date of planDays(weekStart(now), planStart).filter((day) => day <= now)) {
    const saved = history.find((row) => row.date === date)?.workout;
    const workout = saved?.type ? saved : workoutForDate(workoutPlan, date);
    const walk = workout?.walk;
    left -= (workout?.makeup_minutes ?? 0) + otherWalking(workout);
    // A day of not feeling well is not made up
    if (workout?.skipped) continue;
    if (walk?.done) left += plannedMinutes(workout, workoutPlan) - (walk.minutes ?? 0);
    else if (walk && date < now && !workout.yoga?.done) left += plannedMinutes(workout, workoutPlan);
  }
  return Math.max(0, Math.round(left));
}

// A walk that was added on a day is walking too, unless it came instead of the planned one
const otherWalking = (workout) => (workout?.replaced?.walk ? 0 : (workout?.others ?? [])
  .filter(({ name, done }) => done && /^(הליכה|הליכון)/.test(name)).reduce((sum, { minutes }) => sum + (minutes ?? 0), 0));

// Walks from before "planned" was kept: until a walk is saved its minutes are the plan, and after that
// the plan is found by the title of the workout
export const plannedMinutes = ({ title, walk }, workoutPlan) =>
  walk.planned ?? (walk.done ? Object.values(workoutPlan.days ?? {}).find((day) => day.title === title)?.walk?.minutes : walk.minutes) ?? 0;

// ---- Physiotherapy: day.physio is { exercise id: { sets, reps, done } } ----

export function lastPhysio(history, id, beforeDate) {
  return history.find((row) => row.date < beforeDate && row.physio?.[id]?.done)?.physio[id] ?? null;
}

export const physioDone = (row, physio) => Boolean(physio) && physio.exercises.every(({ id }) => row.physio?.[id]?.done);

// physio.days are fixed weekdays, also when the workouts of two days are swapped
// physio.earlier: { until, days }, the weekdays before the plan changed, so past weeks stay as they were
export const physioDates = (start, { days, earlier }, planStart) => planDays(start, planStart)
  .filter((date) => (earlier && date < earlier.until ? earlier.days : days).includes(weekday(date)));

export const weekPhysio = (rows, start, physio) =>
  rows.filter((row) => row.date >= start && row.date <= addDays(start, 6) && physioDone(row, physio)).length;

// Anything that was already done on a day, also only part of it
export const didSomething = (workout) => Boolean(workout?.exercises?.some((exercise) => exercise.done) || workout?.walk?.done || workout?.yoga?.done || workout?.extra_done || workout?.makeup_minutes || workout?.others?.some((other) => other.done));

// Optional exercises, and exercises that were moved to another day, do not count
export function workoutDone(workout) {
  if (!workout?.type || workout.skipped) return false;
  const others = workout.others ?? [];
  const exercises = (workout.exercises ?? []).filter((exercise) => !exercise.moved_to && !exercise.optional);
  if (![...exercises, ...others].every((item) => item.done)) return false;
  if (['strength', 'other'].includes(workout.type)) return exercises.length + others.length > 0;
  return Boolean(workout.walk?.done || workout.yoga?.done);
}

// ---- Activities next to the workout, such as yoga: day.activities is { id: { minutes, done } } ----

// They have fixed weekdays, also when the workouts of two days are swapped
export const activitiesOn = (workoutPlan, date) => (workoutPlan.activities ?? [])
  .filter(({ days }) => days.includes(weekday(date)))
  .map(({ id, name, optional_days: optional = [] }) => ({ id, name, optional: optional.includes(weekday(date)) }));

// ---- How a day ended ----

// Close to the target counts, and so far below it does not: eating too little is not a success
const BELOW = 100;
const ABOVE = 50;

// missing: the names of what was planned for the day and not done, without optional things
// room: calories that were kept for coffee and not drunk. They are not missing.
export function dayResult({ date, food_log: foodLog, workout, activities }, target, workoutPlan, room = 0) {
  const calories = Math.round(dayTotals(foodLog).calories);
  const difference = calories - target;
  // The free meal is not counted, so a day with one is naturally lower
  const isFree = foodLog.some((entry) => entry.free_meal);
  let food = 'met';
  if (!hasFood(foodLog)) food = 'empty';
  else if (difference > ABOVE) food = 'over';
  else if (difference + room < -BELOW && !isFree) food = 'under';
  const missing = activitiesOn(workoutPlan, date).filter(({ id, optional }) => !optional && !activities?.[id]?.done).map(({ name }) => name);
  if (workout?.type && workout.type !== 'rest' && !workout.skipped && !workoutDone(workout)) missing.unshift('האימון');
  return { calories, difference, food, missing, success: food === 'met' && !missing.length };
}

// ---- Weekly summary, Sunday to Saturday ----

// rows: { date, weight, workout, food_log }, newest first. Today is left out of the average until it ends.
// Food and workouts count only from the day the plan began. A weigh-in always counts.
export function weekSummary(rows, start, now, workoutPlan, planStart = null) {
  const end = addDays(start, 6);
  const week = rows.filter((row) => row.date >= start && row.date <= end);
  const inPlan = week.filter((row) => !planStart || row.date >= planStart);
  const logged = inPlan.filter((row) => row.date < now && hasFood(row.food_log));
  const total = logged.reduce((sum, row) => sum + dayTotals(row.food_log).calories, 0);
  const weighed = week.filter((row) => row.weight !== null);
  const before = rows.find((row) => row.date < start && row.weight !== null) ?? (weighed.length > 1 ? weighed.at(-1) : null);
  return {
    workouts: inPlan.filter((row) => workoutDone(row.workout)).length,
    plannedWorkouts: planDays(start, planStart).filter((date) => (workoutPlan.days?.[weekday(date)]?.type ?? 'rest') !== 'rest' && !week.some((row) => row.date === date && row.workout?.skipped)).length,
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

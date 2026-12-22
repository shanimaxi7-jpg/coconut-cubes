// All calculations. Nothing here touches the page or the network.

export const SLOTS = [
  { id: 'breakfast', name: 'בוקר' },
  { id: 'lunch', name: 'צהריים' },
  { id: 'snack', name: 'ביניים' },
  { id: 'dinner', name: 'ערב' },
];
export const DAY_LETTERS = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'];
export const DAY_NAMES = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];

// ---- Dates: "YYYY-MM-DD" strings, and the day changes at midnight in Israel ----

export const today = (now = new Date()) => now.toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
export const addDays = (iso, count) => new Date(Date.parse(iso) + count * 86400000).toISOString().slice(0, 10);
export const weekday = (iso) => new Date(iso).getUTCDay();
export const weekStart = (iso) => addDays(iso, -weekday(iso));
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

// The free meal is kept in the log and is not counted
export const dayTotals = (foodLog) => sumItems(foodLog.filter((entry) => !entry.free_meal).flatMap((entry) => entry.items));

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

// Two weeks are always ready. The previous week stays only for comparison.
export function planWeeks(menuPlan, meals, targets, date) {
  const current = weekStart(date);
  const plan = {};
  for (const start of [addDays(current, -7), current, addDays(current, 7)]) {
    if (menuPlan[start]) plan[start] = menuPlan[start];
    else if (start >= current) {
      const week = buildWeek(meals, targets, plan[addDays(start, -7)]);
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

// A new workout starts from the numbers of the last time
export function workoutForDate(workoutPlan, history, date) {
  const plan = workoutPlan.days?.[weekday(date)];
  if (!plan) return null;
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
      };
    }),
    walk: plan.walk ? { minutes: plan.walk.minutes ?? null, speed: null, incline: plan.walk.incline ?? null, calories: null, done: false } : null,
    yoga: plan.yoga ? { done: false } : null,
  };
}

// ---- Weight chart ----

// Places the points in a width x height box. Dates run from left to right, as in the design.
export function chartGeometry(points, target, { width, height, left, right, top, bottom }) {
  const values = [...points.map((point) => point.weight), target];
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
  return { points: points.map((point) => ({ ...point, x: x(point.date), y: y(point.weight) })), targetY: y(target), ticks };
}

// Describes the day to the model. All the numbers are calculated here and not by the model.
import { DAY_NAMES, SLOTS, activitiesOn, addDays, coffeeRoom, dayTotals, eatenEntries, hasFood, isReplaced, isSkipped, menuForDate, slotName, sumItems, timeText, weekday } from '../js/calc.js';

export const caloriesLeft = ({ profile, day }) => Math.round(profile.calorie_target - dayTotals(day.food_log).calories);

// Calories for a meal: what the menu planned for it, but not more than what is left
export function caloriesForMeal(data, slot, date) {
  const share = { breakfast: 0.25, lunch: 0.33, snack: 0.13, dinner: 0.29 }[slot];
  const menu = date === data.now ? data.day.menu : menuForDate(data.profile.menu_plan, data.meals, date);
  const planned = menu[slot]?.calories ?? Math.round(data.profile.calorie_target * share);
  if (date !== data.now) return planned;
  const left = caloriesLeft(data);
  return left >= 150 ? Math.min(planned, left) : planned;
}

export function describeDay(data, exercises) {
  const { profile, day, history, meals, now } = data;
  const totals = dayTotals(day.food_log);
  const left = caloriesLeft(data);
  const tomorrow = addDays(now, 1);
  const skipped = SLOTS.filter(({ id }) => isSkipped(day.food_log, id)).map(({ name }) => name);
  const logged = history.filter((row) => row.date < now && hasFood(row.food_log));
  const average = logged.length ? Math.round(logged.reduce((sum, row) => sum + dayTotals(row.food_log).calories, 0) / logged.length) : null;

  return [
    `היום: ${now}, יום ${DAY_NAMES[weekday(now)]}, השעה ${new Date().toLocaleTimeString('he-IL', { timeZone: 'Asia/Jerusalem', hour: '2-digit', minute: '2-digit' })}.`,
    `יעד קלוריות: ${profile.calorie_target}. נאכל: ${Math.round(totals.calories)}. ${left >= 0 ? `נשארו: ${left}` : `חריגה של: ${-left}`}.`,
    coffeeRoom(profile.drinks, day.food_log) > 0 && `מתוך מה שנשאר, ${coffeeRoom(profile.drinks, day.food_log)} קלוריות שמורות לכוסות הקפה שלה היום. בהצעה לארוחה משאירים להן מקום.`,
    `יעד חלבון: ${profile.protein_target} גרם. נאכל: ${Math.round(totals.protein)} גרם.`,
    average !== null && `ממוצע קלוריות בימים האחרונים שתועדו: ${average}.`,
    `מה נאכל היום: ${eatenEntries(day.food_log).filter((entry) => entry.items.length).map(describeEntry).join('; ') || 'עוד לא תועד אוכל'}.`,
    skipped.length > 0 && `ארוחות שהיא לא אכלה היום: ${skipped.join(', ')}.`,
    `התפריט של היום: ${describeMenu(Object.fromEntries(Object.entries(day.menu).filter(([slot]) => !isReplaced(day.food_log, slot))))}.`,
    `התפריט של מחר, ${tomorrow}: ${describeMenu(menuForDate(profile.menu_plan, meals, tomorrow))}.`,
    `האימון של היום: ${describeWorkout(day.workout, exercises)}${describeActivities(profile, now, day.activities)}.`,
    `האימון של מחר: ${describeWorkout(data.tomorrowWorkout, exercises)}${describeActivities(profile, tomorrow)}.`,
    describeRules(profile),
  ].filter(Boolean).join('\n');
}

const DIETS = { vegetarian: 'היא צמחונית: בלי בשר, עוף ודגים.', no_meat: 'היא לא אוכלת בשר ועוף. דגים מותרים.' };
export const describeRules = (profile) => [DIETS[profile.diet], profile.food_rules && `העדפות האוכל שלה: ${profile.food_rules}`].filter(Boolean).join('\n');

// Only the names, so an update can say exactly which one it is about
export function describeKitchen({ kitchen, drinks }) {
  const states = { cooked: '', thawed: ', הופשר', frozen: ', במקפיא' };
  const boxes = (kitchen?.items ?? []).map(({ name, portions, state }) => `${name}${portions > 0 ? ` (${portions} מנות)` : ''}${states[state] ?? ''}`);
  return [
    `במקרר בקופסאות: ${boxes.join('; ') || 'אין'}.`,
    `מוצרים בבית: ${(kitchen?.home ?? []).map(({ name }) => name).join(', ') || 'לא רשום'}.`,
    `המשקאות שלה: ${[...(drinks ?? []).map(({ name }) => name), 'מים'].join(', ')}.`,
  ].join('\n');
}

export const describeExercises = (exercises) => `תרגילים מוכרים (exercise_id: שם): ${Object.entries(exercises).map(([id, { name }]) => `${id}: ${name}`).join(', ')}.`;

function describeEntry(entry) {
  const { calories, protein } = sumItems(entry.items);
  return `${slotName(entry.slot)}${entry.time ? ` בשעה ${timeText(entry.time)}` : ''}: ${entry.items.map((item) => (entry.cups ? `${item.name}, ${item.amount}` : item.name)).join(', ')} (${calories} קלוריות, ${protein} גרם חלבון${entry.free_meal ? ', ארוחה חופשית שלא נספרת' : ''})`;
}

const describeMenu = (menu) => SLOTS.filter(({ id }) => menu[id])
  .map(({ id, name }) => `${name} (${id}): ${menu[id].name}, ${menu[id].calories} קלוריות`).join('; ') || 'אין תפריט';

const describeActivities = (profile, date, done = {}) => activitiesOn(profile.workout_plan ?? {}, date)
  .map(({ id, name, optional }) => `; ובנוסף ${name}${optional ? ' (רשות)' : ''}${done[id]?.done ? ', בוצע' : ''}`).join('');

function describeWorkout(workout, exercises) {
  if (!workout?.type || workout.type === 'rest') return 'מנוחה';
  if (workout.skipped) return `${workout.title}: לא התאמנה, כי לא הרגישה טוב`;
  const others = (workout.others ?? []).map(({ name, minutes, done }) => `${name}${minutes ? ` ${minutes} דקות` : ''}${done ? ', בוצע' : ''}`);
  const list = (workout.exercises ?? []).filter((exercise) => !exercise.moved_to).map((exercise) =>
    `${exercises[exercise.exercise_id]?.name ?? exercise.name} (${exercise.exercise_id}) ${exercise.sets}x${exercise.reps}${exercise.weight ? ` עם ${exercise.weight} ק"ג` : ''}${exercise.note ? `, ${exercise.note}` : ''}${exercise.done ? ', בוצע' : ''}`);
  const walk = workout.walk && `הליכה${workout.walk.minutes ? ` ${workout.walk.minutes} דקות` : ''}${workout.walk.incline ? ` בשיפוע ${workout.walk.incline}` : ''}${workout.walk.done ? ', בוצעה' : ''}`;
  return [workout.title, workout.extra, walk, ...others, ...list].filter(Boolean).join('; ');
}

// Checks every answer of the model. Nothing is used before its structure is checked.
import { readFileSync } from 'node:fs';
import { SLOTS, addDays, sumItems } from '../js/calc.js';
import { UPDATE_KINDS } from './_prompt.js';

const PRODUCT_NAMES = new Set(JSON.parse(readFileSync(new URL('../data/shopping.json', import.meta.url), 'utf8')).products.map(({ name }) => name));

const SLOT_IDS = SLOTS.map((slot) => slot.id);
const UNITS = ['גרם', 'מ"ל', 'יחידה', 'כף', 'כפית', 'פרוסה'];

const bad = (what) => new Error(`The answer has the wrong structure: ${what}`);

function string(value, max, what) {
  if (typeof value !== 'string' || !value.trim()) throw bad(what);
  return value.trim().slice(0, max);
}
function number(value, min, max, what) {
  if (!Number.isFinite(value) || value < min || value > max) throw bad(what);
  return value;
}
function array(value, min, max, what) {
  if (!Array.isArray(value) || value.length < min || value.length > max) throw bad(what);
  return value;
}

const readFood = (item) => ({
  name: string(item?.name, 120, 'food name'),
  amount: typeof item.amount === 'string' ? item.amount.trim().slice(0, 60) : '',
  calories: Math.round(number(item.calories, 0, 5000, 'calories')),
  protein: Math.round(number(item.protein, 0, 500, 'protein')),
});

// What a food took from the groceries at home. It is only an extra, so a wrong row is left out and nothing fails.
function readEaten(item) {
  const food = readFood(item);
  if (!Array.isArray(item.uses)) return food;
  const uses = item.uses.filter((use) => typeof use?.name === 'string' && use.name.trim() && Number.isFinite(use.grams) && use.grams > 0 && use.grams <= 10000)
    .slice(0, 20).map((use) => ({ name: use.name.trim().slice(0, 60), grams: Math.round(use.grams) }));
  return { ...food, uses };
}

const readMeal = (meal) => ({
  name: string(meal?.name, 120, 'meal name'),
  calories: Math.round(number(meal.calories, 1, 3000, 'meal calories')),
  protein: Math.round(number(meal.protein, 0, 300, 'meal protein')),
  ingredients: array(meal.ingredients, 1, 25, 'ingredients').map((ingredient) => ({
    item: string(ingredient?.item, 80, 'ingredient'),
    amount: number(ingredient.amount, 0, 5000, 'ingredient amount'),
    unit: UNITS.includes(ingredient.unit) ? ingredient.unit : 'יחידה',
  })),
  steps: array(meal.steps, 1, 12, 'steps').map((step) => string(step, 400, 'step')),
});

// ---- Dairy ----

const DAIRY = "חלב|חלבי|חלבית|גבינה|גבינת|גבינות|קוטג['׳]?|יוגורט|שמנת|חמאה|חמאת|מוצרלה|פרמזן|פטה|ריקוטה|מסקרפונה|צפתית|קשקבל|חלומי|צ['׳]דר|גאודה|אמנטל|סקיר|מעדן|קפיר|אשל|גלידה|גלידת|קרם פרש";
const PLANT = 'סויה|קוקוס|שקדים|שיבולת שועל|קשיו|אורז|בוטנים|אגוזים|שומשום|בננה|טבעוני|צמחי|פרווה';
// Hebrew letters on both sides are checked, so "חלבון" is not read as "חלב"
const DAIRY_WORD = new RegExp(`(?<![א-ת])[ובהלמ]{0,2}(?:${DAIRY})(?![א-ת])`);
const PLANT_PHRASE = new RegExp(`(?:${DAIRY})\\s+(?:על בסיס\\s+)?(?:${PLANT})[א-ת]{0,2}(?![א-ת])`, 'g');
const WITHOUT_DAIRY = /(?:ללא|בלי|נטול)\s+(?:מוצרי\s+)?חלב/g;
// These two are also the colour white, so they count only as the first word
const LABANE = /^\s*(?:לבן|לבנה|לאבנה)(?![א-ת])/;

export function hasDairy(text) {
  const clean = text.replace(PLANT_PHRASE, '').replace(WITHOUT_DAIRY, '');
  return DAIRY_WORD.test(clean) || LABANE.test(clean);
}

const mealHasDairy = (meal) => hasDairy(meal.name) || meal.ingredients.some((ingredient) => hasDairy(ingredient.item));

// ---- One reader for each action ----

export function readEstimate(result, mustAnswer) {
  if (result.status === 'question' && !mustAnswer) return { question: string(result.question, 300, 'question') };
  const items = array(result.items, 1, 20, 'items').map(readEaten);
  return { estimated: true, items, total: sumItems(items) };
}

export function readSuggestion(result) {
  const meal = readMeal(result.meal);
  return { estimated: true, meal, note: typeof result.note === 'string' ? result.note.trim().slice(0, 300) : '', dairy: mealHasDairy(meal) };
}

export function readSweet(result) {
  const item = readFood(result);
  return { estimated: true, item, dairy: hasDairy(`${item.name} ${item.amount}`) };
}

// Groceries or a receipt. A line that cannot be read is left out, because the rest is still useful.
export function readPurchase(result, now) {
  const positive = (value, max) => (Number.isFinite(value) && value > 0 && value <= max ? value : null);
  const items = array(result.items ?? [], 0, 100, 'purchase items').filter((item) => typeof item?.name === 'string' && item.name.trim()).map((item) => ({
    name: item.name.trim().slice(0, 60),
    product: PRODUCT_NAMES.has(item.product) ? item.product : null,
    count: positive(item.count, 200), grams: positive(item.grams, 50000), paid: positive(item.paid, 5000),
    food: item.is_food !== false,
    instead_of: typeof item.instead_of === 'string' ? item.instead_of.trim().slice(0, 60) : '',
  }));
  const isDate = /^\d{4}-\d\d-\d\d$/.test(result.date ?? '') && result.date <= now && result.date > addDays(now, -400);
  return {
    items, date: isDate ? result.date : null, total: positive(result.total, 20000),
    store: typeof result.store === 'string' && result.store.trim() ? result.store.trim().slice(0, 60) : null,
  };
}

export const readTranscript = (result) => ({ text: typeof result.text === 'string' ? result.text.trim().slice(0, 600) : '' });

// changes: what happened, one row for each thing, and then a change of the plan
export function readChat(result, now, exercises) {
  const updates = Array.isArray(result.updates) ? result.updates.slice(0, MAX_UPDATES) : [];
  const read = updates.map((update) => readUpdate(update, now, exercises));
  const plan = readPlanChange(result, now, exercises);
  const changes = [...read.filter(Boolean), ...plan];
  // A row that cannot be read must not disappear quietly
  const isMissing = read.some((update) => !update);
  return {
    text: [string(result.text, 1500, 'chat text'), isMissing && 'חלק ממה שכתבת לא הובן, אז הוא לא ברשימה. אפשר לכתוב אותו שוב.'].filter(Boolean).join('\n'),
    changes, dairy: plan.some(({ kind, meal }) => kind === 'meal' && mealHasDairy(meal)),
  };
}

const MAX_UPDATES = 20;
const FOOD_SLOTS = [...SLOT_IDS, 'extra', 'night', 'drink'];
const FEELINGS = ['easy', 'right', 'hard', 'pain'];
const NEEDS_NAME = ['drank', 'bought', 'finished', 'cooked', 'thawed', 'frozen', 'opened', 'to_buy', 'not_to_buy', 'other_workout', 'workout_part'];

// Something that already happened. null when it cannot be used.
function readUpdate(update, now, exercises) {
  const { kind } = update ?? {};
  if (!UPDATE_KINDS.includes(kind)) return null;
  const words = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
  const amount = (value, max) => (Number.isFinite(value) && value > 0 && value <= max ? value : null);
  const date = words(update.date, 10) || now;
  if (!/^\d{4}-\d\d-\d\d$/.test(date) || date > now || date < addDays(now, -6)) return null;
  const name = words(update.name, 60);
  if (NEEDS_NAME.includes(kind) && !name) return null;
  const base = { kind, date };
  const whole = (value, max) => (amount(value, max) === null ? null : Math.max(1, Math.round(value)));
  // In halves, and a cup when it was not said how many
  const cups = (value) => Math.max(0.5, Math.round((amount(value, 20) ?? 1) * 2) / 2);

  switch (kind) {
    case 'ate': {
      if (!FOOD_SLOTS.includes(update.slot)) return null;
      try {
        return { ...base, slot: update.slot, time: /^([01]\d|2[0-3]):[0-5]\d$/.test(update.time ?? '') ? update.time : null, out: update.out === true, items: array(update.items, 1, 20, 'items').map(readEaten) };
      } catch {
        return null;
      }
    }
    case 'drank': return { ...base, name, count: cups(update.count) };
    case 'bought': return { ...base, name, product: PRODUCT_NAMES.has(update.product) ? update.product : null, count: amount(update.count, 200), grams: amount(update.grams, 50000) };
    case 'cooked': return { ...base, name, portions: whole(update.portions, 40), recipe: words(update.recipe, 450) };
    case 'other_workout': return { ...base, name, minutes: whole(update.minutes, 600), instead: ['all', 'extra'].includes(update.instead) ? update.instead : null };
    case 'workout_part': return { ...base, name, minutes: whole(update.minutes, 600) };
    case 'exercise': {
      const id = update.exercise_id;
      if (typeof id !== 'string' || !(Object.hasOwn(exercises, id) || /^custom:.{1,80}$/.test(id))) return null;
      return { ...base, exercise_id: id, name: exercises[id]?.name ?? id.slice(7), sets: whole(update.sets, 20), reps: whole(update.reps, 200), weight: amount(update.weight, 500), feel: FEELINGS.includes(update.feel) ? update.feel : null };
    }
    case 'weighed': return update.weight >= 30 && update.weight <= 250 ? { ...base, weight: Math.round(update.weight * 10) / 10 } : null;
    default: return { ...base, ...(name && { name }) };
  }
}

function readPlanChange({ meal_change: mealChange, workout_change: workout }, now, exercises) {
  const readSlot = (slot) => { if (!SLOT_IDS.includes(slot)) throw bad('slot'); return slot; };
  const readDate = (date) => { if (!/^\d{4}-\d\d-\d\d$/.test(date) || date < now || date > addDays(now, 6)) throw bad('date'); return date; };

  const changes = [];
  if (mealChange?.meal) changes.push({ kind: 'meal', date: readDate(mealChange.date), slot: readSlot(mealChange.slot), meal: readMeal(mealChange.meal) });
  if (!workout?.type) return changes;

  const date = readDate(workout.date);
  if (!['strength', 'walk', 'yoga', 'rest'].includes(workout.type)) throw bad('workout type');
  const list = workout.type === 'strength' ? array(workout.exercises, 1, 15, 'exercises') : [];
  return [...changes, {
    kind: 'workout', date,
    workout: {
      type: workout.type,
      title: string(workout.title, 80, 'workout title'),
      exercises: list.map((exercise) => {
        const known = Object.hasOwn(exercises, exercise.exercise_id ?? '') ? exercise.exercise_id : null;
        const name = known ? exercises[known].name : string(exercise.name, 80, 'exercise name');
        return {
          exercise_id: known ?? `custom:${name}`, name,
          sets: Math.round(number(exercise.sets, 1, 20, 'sets')), reps: Math.round(number(exercise.reps, 1, 200, 'reps')),
          weight: Number.isFinite(exercise.weight) && exercise.weight > 0 && exercise.weight <= 500 ? exercise.weight : null,
        };
      }),
      minutes: Number.isFinite(workout.minutes) && workout.minutes > 0 && workout.minutes <= 600 ? workout.minutes : null,
      incline: Number.isFinite(workout.incline) && workout.incline >= 0 && workout.incline <= 30 ? workout.incline : null,
    },
  }];
}

// What was written in the chat, and what it changes: the food, the kitchen, the shopping list, the workouts and the
// weight. The assistant only turns the words into rows. What each row does is here, with the same rules as the
// screens. No page code here.
// A row: { id, kind, date, ... }, read and checked in api/_answer.js.
// context: { shop, meals, history, stock, drinks, workoutPlan, exercises, performed }.
import { DRINK, activitiesOn, addCup, addEntry, cupsText, plannedMinutes, slotName, sumItems, timeOn } from './calc.js';
import { boxText, clearMatch, fridgeMatches, hasBox, linkClear, moveBoxes } from './from-fridge.js';
import { buyAgain, dontBuy, groceryName, placeOf, setPlace, setToBuy } from './groceries.js';
import { keepOfBox, kindOf, setMark } from './keeping.js';
import { isFrozen, moveTo, suggestedKeep } from './kitchen.js';
import { bringHome, gramsBought, nameAtHome } from './receipts.js';
import { gramsText, rememberCooked } from './stock.js';
import { addExercise, addOther } from './workout-edit.js';

const WATER = { id: 'water', name: 'מים', calories: 0, protein: 0 };
// When a meal of an earlier day was, if it was not said
const USUAL = { breakfast: '09:00', lunch: '13:00', snack: '16:30', dinner: '19:30', extra: '17:00', night: '23:00', drink: '12:00' };

const KITCHEN = ['bought', 'finished', 'cooked', 'thawed', 'frozen', 'opened', 'to_buy', 'not_to_buy'];
export const isKitchen = ({ kind }) => KITCHEN.includes(kind);

// ---- What a row is about ----

const drinkNamed = (drinks, name) => [...drinks, WATER].find((drink) => drink.name === name)
  ?? [...drinks, WATER].find((drink) => drink.name.includes(name) || name.includes(drink.name)) ?? null;

// The box in the fridge with this name, or the one that is clearly meant
function boxNamed(kitchen, name) {
  const all = fridgeMatches(kitchen.items, name);
  return kitchen.items.find((item) => item.name === name) ?? clearMatch(kitchen.items, name) ?? (all.length === 1 ? all[0].item : null);
}

function groceryNamed(shop, kitchen, name) {
  // Only a full name: a hard egg that is finished is not all the eggs
  const wanted = [name, groceryName(shop, name)];
  return kitchen.home.find((row) => wanted.includes(row.name))?.name ?? null;
}

// Found before anything is saved, because another row of the same message can take the box out
export const atHome = (shop, kitchen, name) => {
  const box = boxNamed(kitchen, name);
  // A box is meant when it has the name itself. "Lemon" is the lemons, and "half a lemon" is the box.
  const grocery = box?.name === name ? null : groceryNamed(shop, kitchen, name);
  return grocery ? { grocery } : box ? { box } : {};
};

// The part of the day that a name speaks about, such as the walk or the bicycle after the workout
function partNamed(day, name, workoutPlan) {
  const { workout } = day;
  const has = (words) => words.test(name);
  if (workout.extra && (workout.extra.includes(name) || (has(/אופני/) && /אופני/.test(workout.extra)))) return { type: 'extra' };
  if (workout.walk && has(/הליכ/)) return { type: 'walk' };
  if (workout.yoga && has(/יוגה/)) return { type: 'yoga' };
  const activity = activitiesOn(workoutPlan, day.date).find((other) => name.includes(other.name) || other.name.includes(name));
  if (activity) return { type: 'activity', id: activity.id };
  const other = workout.others?.find((item) => !item.done && item.name === name);
  return other ? { type: 'other', id: other.id } : null;
}

const instead = (day, { instead: place }) => (place === 'extra' && !day.workout.extra ? (day.workout.exercises?.length ? null : 'all') : place);

// ---- In words, before it is saved ----

const count = (number, one, many) => (number === 1 ? one : `${number} ${many}`);
const minutesText = (minutes) => minutes && `${minutes} דקות`;
const NOT_FOUND = 'לא מצאתי את זה במטבח, אז זה לא ישתנה.';

// Returns { title, note, isLost }. isLost: there is nothing that it can change.
export function describeRow(row, day, kitchen, context) {
  const { shop, drinks, workoutPlan } = context;
  const { kind, name } = row;
  const found = ['finished', 'thawed', 'frozen', 'opened'].includes(kind) ? atHome(shop, kitchen, name) : {};
  const foundName = found.grocery ?? found.box?.name;
  const lost = (title) => ({ title, note: NOT_FOUND, isLost: true });
  switch (kind) {
    case 'ate': {
      const items = row.out ? row.items : linkClear(row.items, kitchen);
      const { calories, protein } = sumItems(items);
      const boxes = items.filter(({ box }) => box).map(({ box }) => boxText(box));
      return {
        title: `${slotName(row.slot)}: ${items.map((item) => [item.name, item.amount].filter(Boolean).join(', ')).join(' · ')}`,
        note: [`הערכה: ${Math.round(calories)} קלוריות, ${Math.round(protein)} ג׳ חלבון`, boxes.length > 0 && `יורד מהמקרר: ${boxes.join(', ')}`, row.out && 'בחוץ'].filter(Boolean).join(' · '),
      };
    }
    case 'drank': {
      const drink = drinkNamed(drinks, name);
      if (!drink) return { title: `שתייה: ${name}`, note: 'המשקה לא ברשימה שלך, אז הוא לא יירשם.', isLost: true };
      return { title: `שתייה: ${drink.name}, ${cupsText(row.count)}`, note: `${Math.round(drink.calories * row.count)} קלוריות` };
    }
    case 'bought': {
      const product = nameAtHome(shop, row);
      const grams = gramsBought(shop, row);
      return { title: `קנית: ${product}`, note: ['נכנס הביתה', grams && gramsText(shop, product, grams)].filter(Boolean).join(', ') };
    }
    case 'finished':
      if (!foundName) return lost(`נגמר: ${name}`);
      return { title: `נגמר: ${foundName}`, note: found.box ? 'יורד מהמקרר' : 'יורד מהבית ונכנס לרשימת הקניות' };
    case 'cooked': return { title: `בישלת: ${name}`, note: ['נכנס למקרר', row.portions && count(row.portions, 'מנה אחת', 'מנות'), row.recipe && `מה נכנס: ${row.recipe}`].filter(Boolean).join(' · ') };
    case 'thawed': return { title: `הפשרת: ${foundName ?? name}`, note: 'עובר למקרר, והזמן מתחיל עכשיו' };
    case 'frozen': return { title: `הקפאת: ${foundName ?? name}`, note: 'עובר למקפיא' };
    case 'opened': return found.grocery ? { title: `פתחת: ${found.grocery}`, note: 'הזמן שהוא טוב נספר מהיום' } : lost(`פתחת: ${name}`);
    case 'to_buy': return { title: `לקנות: ${groceryName(shop, name)}`, note: 'נכנס לרשימת הקניות' };
    case 'not_to_buy': return { title: `לא לקנות: ${groceryName(shop, name)}`, note: 'יורד מרשימת הקניות' };
    case 'other_workout': {
      const place = instead(day, row);
      return { title: [name, minutesText(row.minutes)].filter(Boolean).join(', '), note: place === 'extra' ? `במקום ${day.workout.extra}` : place === 'all' && day.workout.type !== 'rest' ? `במקום ${day.workout.title}` : 'נוסף לאימונים של היום הזה' };
    }
    case 'workout_part': return { title: [name, minutesText(row.minutes)].filter(Boolean).join(', '), note: partNamed(day, name, workoutPlan) ? 'מסומן שביצעת' : 'נוסף לאימונים של היום הזה' };
    case 'exercise': {
      const fields = doneFields(day, row, context);
      return { title: row.name, note: ['מסומן שביצעת', `${fields.sets}×${fields.reps}`, fields.weight !== null && `${fields.weight} ק"ג`, FEEL[row.feel]].filter(Boolean).join(' · ') };
    }
    case 'workout_all': return { title: 'כל האימון', note: `${day.workout.title}: הכול מסומן שביצעת`, isLost: !day.workout.type || day.workout.type === 'rest' };
    case 'sick': return { title: 'לא הרגשת טוב', note: 'היום לא נספר כאימון שהוחמץ' };
    default: return { title: `שקילה: ${row.weight} ק"ג`, note: 'נכנס למעקב' };
  }
}

const FEEL = { easy: 'קל', right: 'בדיוק', hard: 'קשה', pain: 'כאב' };

// ---- The day ----

const sameExercise = (id) => (item) => item.exercise_id === id && !item.moved_to;
const newExercise = ({ exercise_id: id, name, sets, reps }, { exercises }) => {
  const target = { sets: sets ?? 3, reps: reps ?? 12 };
  return { exercise_id: id, ...target, target, ...(!exercises[id] && { name }), weight: null, done: false, moved_from: null };
};

function doneFields(day, row, context) {
  const exercise = day.workout.exercises?.find(sameExercise(row.exercise_id)) ?? newExercise(row, context);
  const { target, ...fields } = context.performed(exercise, day.date);
  const { sets, reps, weight, feel } = row;
  return { ...fields, ...(sets && { sets }), ...(reps && { reps }), ...(weight !== null && { weight }), ...(feel && { feel }), target, done: true };
}

function finishPart(day, part, minutes, workoutPlan) {
  const { workout } = day;
  if (part.type === 'extra') {
    workout.extra_done = true;
    if (minutes) workout.extra = workout.extra.replace(/^\d+/, String(minutes));
  } else if (part.type === 'walk') {
    workout.walk = { ...workout.walk, planned: plannedMinutes(workout, workoutPlan) || null, ...(minutes && { minutes }), done: true };
  } else if (part.type === 'yoga') {
    workout.yoga = { ...workout.yoga, ...(minutes && { minutes }), done: true };
  } else if (part.type === 'activity') {
    day.activities[part.id] = { minutes: minutes ?? day.activities[part.id]?.minutes ?? null, done: true };
  } else {
    Object.assign(workout.others.find(({ id }) => id === part.id), { done: true, ...(minutes && { minutes }) });
  }
}

const addOnce = (day, { id, name, minutes }, place) => {
  if (!day.workout.others?.some((other) => other.id === id)) addOther(day, { id, name, minutes, done: true }, place);
};

// items: the foods of the row, already linked to the boxes that they came from
export function applyToDay(day, row, context, { items = row.items, now = new Date(), isToday = true } = {}) {
  const { workoutPlan } = context;
  const { kind } = row;
  if (kind === 'ate') {
    if (day.food_log.some((entry) => entry.id === row.id)) return;
    const time = row.time || !isToday ? timeOn(day.date, row.time ?? USUAL[row.slot]) : now.toISOString();
    day.food_log = addEntry(day.food_log, { id: row.id, slot: row.slot, items, source: 'text', place: row.out ? 'out' : 'home', estimated: true, photo_path: null, time });
  } else if (kind === 'drank') {
    const drink = drinkNamed(context.drinks, row.name);
    for (let left = drink ? row.count : 0; left > 0; left -= 1) day.food_log = addCup(day.food_log, drink, left < 1 ? 0.5 : 1);
  } else if (kind === 'weighed') {
    day.weight = row.weight;
  } else if (kind === 'sick') {
    day.workout.skipped = 'sick';
  } else {
    // Something was done after all
    if (kind !== 'other_workout' || day.workout.skipped) delete day.workout.skipped;
    if (kind === 'other_workout') addOnce(day, row, instead(day, row));
    if (kind === 'workout_part') {
      const part = partNamed(day, row.name, workoutPlan);
      if (part) finishPart(day, part, row.minutes, workoutPlan);
      else addOnce(day, row, null);
    }
    if (kind === 'exercise') {
      const fields = doneFields(day, row, context);
      day.workout.exercises ??= [];
      if (!day.workout.type || day.workout.type === 'rest') Object.assign(day.workout, { type: 'strength', title: 'אימון כוח' });
      if (!day.workout.exercises.some(sameExercise(row.exercise_id))) addExercise(day.workout.exercises, newExercise(row, context));
      Object.assign(day.workout.exercises.find(sameExercise(row.exercise_id)), fields);
    }
    if (kind === 'workout_all') {
      for (const exercise of day.workout.exercises ?? []) if (!exercise.done && !exercise.moved_to && !exercise.optional) Object.assign(exercise, context.performed(exercise, day.date), { done: true });
      for (const type of ['extra', 'walk']) if (day.workout[type]) finishPart(day, { type }, null, workoutPlan);
      if (day.workout.yoga && !day.workout.walk) finishPart(day, { type: 'yoga' }, null, workoutPlan);
    }
  }
}

// ---- The kitchen ----

// found: from atHome, by the kitchen as it was shown
export function applyToKitchen(kitchen, row, { shop, meals, stock }, { items = row.items, found = atHome(shop, kitchen, row.name ?? ''), now = new Date() } = {}) {
  const { kind, name } = row;
  if (kind === 'ate') { if (hasBox(items)) moveBoxes(kitchen, [], items); return; }
  if (kind === 'bought') {
    const leftOf = (product) => stock.find((other) => other.name === product)?.left ?? 0;
    bringHome(kitchen, shop, [row], { leftOf, date: row.isPast ? row.date : null, now: now.getTime(), from: 'hand' });
    return;
  }
  if (kind === 'cooked') {
    if (kitchen.items.some(({ id }) => id === row.id)) return;
    const item = { id: row.id, name, state: 'cooked', kind: 'cooked', since: row.isPast ? timeOn(row.date, '19:00') : now.toISOString(), keep: keepOfBox(name) ?? suggestedKeep('cooked', 'cooked'), recipe: row.recipe, portions: row.portions, made: row.portions, calories: null, protein: null, typed: false };
    kitchen.items.push(item);
    rememberCooked(kitchen, shop, meals, item);
    return;
  }
  if (kind === 'to_buy') {
    const product = groceryName(shop, name);
    if (!kitchen.to_buy.includes(product)) kitchen.to_buy.push(product);
    buyAgain(kitchen, product);
    return;
  }
  if (kind === 'not_to_buy') { dontBuy(kitchen, groceryName(shop, name)); return; }

  const { grocery } = found;
  const box = found.box && kitchen.items.find(({ id }) => id === found.box.id);
  if (kind === 'opened') { if (grocery) setMark(kitchen, grocery, { opened: now.toISOString() }); return; }
  if (kind === 'finished') {
    if (grocery) setToBuy(kitchen, grocery);
    else if (box) kitchen.items = kitchen.items.filter((item) => item !== box);
    return;
  }
  // thawed or frozen
  if (grocery) {
    const place = kind === 'frozen' ? 'freezer' : 'fridge';
    if (kind === 'thawed' && placeOf(shop, kitchen, grocery) !== 'freezer') setMark(kitchen, grocery, { moved: { from: 'freezer', time: now.toISOString() } });
    else setPlace(shop, kitchen, grocery, place);
  } else if (found.box) {
    if (box && isFrozen(box) !== (kind === 'frozen')) moveTo(box, kind, now);
  } else if (!kitchen.items.some(({ id }) => id === row.id)) {
    const meat = kindOf(name);
    const raw = kind === 'thawed' ? meat ?? 'other' : meat ?? 'cooked';
    kitchen.items.push({ id: row.id, name, state: kind, kind: raw, since: now.toISOString(), keep: suggestedKeep(kind, raw) });
  }
}

// ---- Taking it back ----

// The keys can come back from the database in another order
const sorted = (value) => {
  if (Array.isArray(value)) return value.map(sorted);
  if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).filter((key) => value[key] !== undefined).sort().map((key) => [key, sorted(value[key])]));
  return value;
};
const same = (a, b) => JSON.stringify(sorted(a ?? null)) === JSON.stringify(sorted(b ?? null));

// How each field is kept: rows with a key, a list of names, an object, or one value
const DAY_FIELDS = { food_log: 'id', activities: 'object', workout: 'value', weight: 'value', menu: 'object' };
const KITCHEN_FIELDS = { home: 'name', items: 'id', cooked: 'id', to_buy: 'names', not_buying: 'names', marks: 'object', places: 'object' };
export const fieldsOf = (isDay) => (isDay ? DAY_FIELDS : KITCHEN_FIELDS);

function parts(value, type) {
  if (type === 'value') return new Map([['', value]]);
  if (type === 'object') return new Map(Object.entries(value ?? {}));
  if (type === 'names') return new Map((value ?? []).map((name) => [name, name]));
  return new Map((value ?? []).map((row) => [row[type], row]));
}

// What is different: rows of { field, key, before, after }
export function differences(before, after, fields) {
  return Object.entries(fields).flatMap(([field, type]) => {
    const [old, next] = [parts(before[field], type), parts(after[field], type)];
    return [...new Set([...old.keys(), ...next.keys()])].filter((key) => !same(old.get(key), next.get(key)))
      .map((key) => ({ field, key, before: old.get(key) ?? null, after: next.get(key) ?? null }));
  });
}

// Puts back what is still as it was saved. What was changed again since then stays, and the function returns false.
export function takeBack(target, changes, fields) {
  let isAll = true;
  for (const { field, key, before, after } of changes) {
    const type = fields[field];
    if (!same(parts(target[field], type).get(key), after)) { isAll = false; continue; }
    if (type === 'value') target[field] = before;
    else if (type === 'object') {
      const { [key]: removed, ...rest } = target[field] ?? {};
      target[field] = before === null ? rest : { ...rest, [key]: before };
    } else {
      const list = target[field] ?? [];
      const at = list.findIndex((row) => (type === 'names' ? row : row[type]) === key);
      if (before === null) target[field] = list.filter((_, index) => index !== at);
      else if (at < 0) target[field] = [...list, before];
      else target[field] = list.map((row, index) => (index === at ? before : row));
    }
  }
  return isAll;
}

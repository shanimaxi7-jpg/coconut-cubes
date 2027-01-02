// Reading and saving. Row Level Security limits every call to the signed-in user.
import { supabase } from './supabase.js';
import { DAYS } from './groceries.js';
import { endingGroceries } from './keeping.js';
import { isOldKitchen, stockAt, upgradeKitchen } from './stock.js';
import { returnPortion, takePortion } from './kitchen.js';
import { hold } from './update.js';
import { SLOTS, addDays, addEntry, coffeeReserve, didSomething, goalReachedOn, isAutomatic, isCookedAlready, isReplaced, menuForDate, planDays, planWeeks, today, weekStart, weekday, workoutForDate, workoutOfPlan } from './calc.js';

// Meals that came with the app and do not suit what she eats are left out. Meals that she added always stay.
const suits = ({ diet }, { source, tags }) => source !== 'seed' || !diet
  || (diet === 'vegetarian' ? tags.includes('צמחוני') : !tags.includes('בשרי'));

export const state = { userId: null, profile: null, meals: [], history: [], exercises: {}, loaded: false };

const BUCKET = 'private-uploads';
const days = new Map();
let weekPromise = null;

function check({ data, error }) {
  if (error) throw error;
  return data;
}

export function forget() {
  Object.assign(state, { userId: null, profile: null, meals: [], history: [], loaded: false });
  days.clear();
}

export async function loadAll(userId) {
  forget();
  state.userId = userId;
  const [profile, meals, history, exercises] = await Promise.all([
    supabase.from('profile').select('*').maybeSingle().then(check),
    supabase.from('meals').select('*').order('name').then(check),
    loadHistory(),
    fetch('data/exercises.json').then((response) => response.json()),
  ]);
  Object.assign(state, { profile, meals: profile ? meals.filter((meal) => suits(profile, meal)) : meals, history, exercises, loaded: true });
}

// Weights, workouts and food of past days, newest first
async function loadHistory() {
  return supabase.from('days').select('date, weight, workout, food_log, measurements, physio, activities').order('date', { ascending: false }).limit(400).then(check);
}

export async function saveProfile(changes) {
  state.profile = check(await hold(supabase.from('profile').update(changes).eq('user_id', state.userId).select().single()));
}

// ---- The kitchen: one column of the profile, used on the phone and on the computer ----

let shop = null;
export async function loadShop() {
  if (!shop) {
    const response = await fetch('data/shopping.json');
    if (!response.ok) throw new Error(`shopping.json: ${response.status}`);
    shop = await response.json();
  }
  return shop;
}

export async function loadKitchen() {
  const { kitchen } = check(await supabase.from('profile').select('kitchen').eq('user_id', state.userId).single());
  state.profile = { ...state.profile, kitchen };
}

// Returns the shop file. Purchases of the first version get an amount here, once.
// fresh: reads the kitchen again, because it may have changed on the other device.
export async function readyKitchen({ fresh = true } = {}) {
  const [shopFile] = await Promise.all([loadShop(), fresh && loadKitchen()]);
  if (isOldKitchen(state.profile.kitchen)) await updateKitchen((kitchen) => upgradeKitchen(kitchen, shopFile, state.meals));
  return shopFile;
}

// What is at home now. ready: from comingMenus.
export const endingNow = () => endingGroceries(shop, state.profile.kitchen, stockNow());
export const stockNow = (ready = []) => stockAt({ kitchen: state.profile.kitchen, history: state.history, meals: state.meals, shop, now: today(), ready });

// Saves only if nobody else saved in the meantime. Otherwise it reloads and applies the change again.
export const updateKitchen = (change) => hold(saveKitchen(change));

async function saveKitchen(change) {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    if (attempt > 0) await loadKitchen();
    const { version } = state.profile.kitchen;
    const kitchen = structuredClone(state.profile.kitchen);
    change(kitchen);
    kitchen.version = version + 1;
    const saved = check(await supabase.from('profile').update({ kitchen }).eq('user_id', state.userId).eq('kitchen->>version', version).select('kitchen').maybeSingle());
    if (saved) {
      state.profile = { ...state.profile, ...saved };
      return;
    }
  }
  throw new Error('conflict');
}

// ---- Receipts: what was bought and what it cost, newest first ----

const newestFirst = (receipts) => receipts.sort((a, b) => (b.bought_on ?? b.added_at).localeCompare(a.bought_on ?? a.added_at));

export const loadReceipts = async () => newestFirst(check(await supabase.from('receipts').select('id, bought_on, store, total, items, added_at').limit(1000)));

// The same id twice is the same receipt, so trying again after a lost connection does not save it twice
export const saveReceipt = async (receipt) => check(await hold(supabase.from('receipts').upsert(receipt)));
export const deleteReceipt = async (id) => check(await hold(supabase.from('receipts').delete().eq('id', id)));

// ---- Eating a ready portion from the fridge ----

// The portion is taken first, so the last one cannot be eaten twice from two devices
// numbers: the calories and the protein of the portion, when the dish was saved without them
export async function eatPortion(date, slot, item, { calories, protein } = item) {
  const id = crypto.randomUUID();
  const { portions, ...box } = item;
  await updateKitchen((kitchen) => takePortion(kitchen, item.id));
  try {
    await updateDay(date, (day) => {
      if (day.food_log.some((entry) => entry.id === id)) return;
      day.food_log = addEntry(day.food_log, {
        id, slot, source: 'fridge', box, place: 'home', estimated: true, photo_path: null, time: new Date().toISOString(),
        items: [{ name: item.name, amount: 'מנה', calories, protein: protein ?? 0 }],
      });
    });
  } catch (error) {
    await updateKitchen((kitchen) => returnPortion(kitchen, box));
    throw error;
  }
}

// Runs once at a time, so two screens cannot build two different menus
export function ensureWeeks() {
  weekPromise ??= buildMissingWeeks().finally(() => { weekPromise = null; });
  return weekPromise;
}

async function buildMissingWeeks() {
  const { profile, meals } = state;
  const targets = { calories: profile.calorie_target - coffeeReserve(profile.drinks), protein: profile.protein_target };
  const plan = planWeeks(profile.menu_plan, meals, targets, today());
  if (Object.keys(plan).sort().join() === Object.keys(profile.menu_plan).sort().join()) return;
  await saveProfile({ menu_plan: plan });
  // Days that were loaded before the menu existed have to be read again
  days.clear();
}

function emptyDay(date) {
  return {
    date,
    menu: menuForDate(state.profile.menu_plan, state.meals, date),
    food_log: [],
    workout: workoutForDate(state.profile.workout_plan, date) ?? {},
    weight: null,
    measurements: {},
    physio: {},
    activities: {},
    celebrated_at: null,
    chat: [],
    updated_at: null,
  };
}

// A saved row can exist before its menu or workout was filled in, for example after a weigh-in
function completeDay(row) {
  const empty = emptyDay(row.date);
  return {
    ...row,
    // The menu of a coming day always comes from the weekly plan
    menu: row.date <= today() && Object.keys(row.menu).length ? row.menu : empty.menu,
    workout: row.workout.type ? row.workout : empty.workout,
  };
}

export async function getDay(date, { fresh = false } = {}) {
  if (!fresh && days.has(date)) return days.get(date);
  const row = check(await supabase.from('days').select('*').eq('date', date).maybeSingle());
  const day = row ? completeDay(row) : emptyDay(date);
  days.set(date, day);
  return day;
}

// Saves only if nobody else saved in the meantime. Otherwise it reloads and applies the change again.
export const updateDay = (date, change) => hold(saveDay(date, change));

async function saveDay(date, change) {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const current = await getDay(date, { fresh: attempt > 0 });
    const next = structuredClone(current);
    change(next);
    const fields = { menu: date > today() ? {} : next.menu, food_log: next.food_log, workout: next.workout, weight: next.weight, measurements: next.measurements, physio: next.physio, activities: next.activities, chat: next.chat, celebrated_at: next.celebrated_at };
    const result = current.updated_at
      ? await supabase.from('days').update(fields).eq('date', date).eq('updated_at', current.updated_at).select().maybeSingle()
      : await supabase.from('days').insert({ ...fields, date }).select().maybeSingle();
    if (result.error && result.error.code !== '23505') throw result.error;
    if (result.data) {
      const saved = completeDay(result.data);
      days.set(date, saved);
      remember(saved);
      return saved;
    }
  }
  throw new Error('conflict');
}

function remember({ date, weight, workout, food_log, measurements, physio, activities }) {
  state.history = [{ date, weight, workout, food_log, measurements, physio, activities }, ...state.history.filter((row) => row.date !== date)]
    .sort((a, b) => b.date.localeCompare(a.date));
}

export const weights = () => state.history.filter((row) => row.weight !== null).map(({ date, weight }) => ({ date, weight })).reverse();
export const currentWeight = () => weights().at(-1)?.weight ?? state.profile.start_weight;

// Only what was filled in changes. null deletes all the measurements of the day.
export const saveMeasurements = (date, values) =>
  updateDay(date, (day) => { day.measurements = values ? { ...day.measurements, ...values } : {}; });

// null deletes the weigh-in
export async function saveWeight(date, weight) {
  await updateDay(date, (day) => { day.weight = weight; });
  if (state.profile.start_weight) await syncGoal();
}

// The trophy follows the weigh-ins, also when one is corrected or deleted
export async function syncGoal() {
  const reached = goalReachedOn(weights(), state.profile.target_weight);
  if (reached !== state.profile.goal_reached_at) await saveProfile({ goal_reached_at: reached });
}

// ---- Changing the menu of one day ----

export async function setMeal(date, slot, meal) {
  if (date <= today()) {
    await updateDay(date, (day) => { day.menu[slot] = { id: meal.id, name: meal.name, calories: meal.calories, protein: meal.protein, chosen: true }; });
    return;
  }
  const plan = structuredClone(state.profile.menu_plan);
  plan[weekStart(date)][weekday(date)][slot] = meal.id;
  await saveProfile({ menu_plan: plan });
  days.delete(date);
}

// A meal that the AI suggested joins the meal bank, so it has instructions and a shopping list
export async function addMeal(slot, { name, calories, protein, ingredients, steps }) {
  const row = { name, calories, protein, ingredients, steps, meal_type: slot, tags: [], source: 'ai' };
  const meal = check(await supabase.from('meals').insert(row).select().single());
  state.meals = [...state.meals, meal];
  return meal;
}

// menus: of the coming seven days, without meals that were already eaten today.
// ready: meals that were cooked for them the day before.
export async function comingMenus() {
  const now = today();
  const [yesterday, ...list] = await Promise.all(Array.from({ length: DAYS + 1 }, (_, index) => getDay(addDays(now, index - 1))));
  const ready = [];
  const menus = list.map((day, index) => Object.fromEntries(SLOTS
    .filter(({ id }) => day.menu[id] && !isReplaced(day.food_log, id) && !day.food_log.some((entry) => entry.slot === id && entry.source === 'menu'))
    .filter(({ id }) => {
      if (!isCookedAlready(list[index - 1] ?? yesterday, day, id, state.meals)) return true;
      ready.push(state.meals.find((meal) => meal.id === day.menu[id].id));
      return false;
    })
    .map(({ id }) => [id, day.menu[id]])));
  return { menus, ready };
}

// ---- Changing the workout of one day ----

// The next day with a workout: after the given date, and not in the past. It is read from the
// days themselves, because two days can be swapped.
async function nextWorkoutDate(date) {
  let next = addDays(date, 1);
  if (next < today()) next = today();
  for (let count = 0; count < 8; count += 1, next = addDays(next, 1)) {
    const { type, skipped } = (await getDay(next)).workout;
    if (type && type !== 'rest' && !skipped) return next;
  }
  throw new Error('No workout day in the coming week');
}

// Swaps the workouts of two days. The weekly plan itself does not change.
export async function swapWorkouts(first, second) {
  const [a, b] = (await Promise.all([getDay(first), getDay(second)])).map((day) => structuredClone(day.workout));
  await updateDay(first, (day) => { day.workout = b; });
  try {
    await updateDay(second, (day) => { day.workout = a; });
  } catch (error) {
    // Only one day was saved, so it goes back to what it was
    await updateDay(first, (day) => { day.workout = a; });
    throw error;
  }
}

// Moves exercises to the next day with a workout, and returns its date. The next day is saved
// first, so a failure in the middle never loses an exercise.
export async function moveExercises(date, ids) {
  const target = await nextWorkoutDate(date);
  const moved = (await getDay(date)).workout.exercises.filter((exercise) => ids.includes(exercise.exercise_id));
  await updateDay(target, ({ workout }) => {
    for (const exercise of moved) {
      if (workout.exercises.some((item) => item.exercise_id === exercise.exercise_id)) continue;
      workout.exercises.push({ ...exercise, done: false, moved_from: date });
    }
  });
  await updateDay(date, ({ workout }) => {
    for (const exercise of workout.exercises) if (ids.includes(exercise.exercise_id)) exercise.moved_to = target;
  });
  return target;
}

// Changes the exercises of one workout of the plan. Coming days that were already saved with it change too.
export async function changePlannedExercises(title, date, mutate) {
  const plan = structuredClone(state.profile.workout_plan);
  const planned = plan.rotation.workouts.find((workout) => workout.title === title);
  mutate(planned.exercises);
  await saveProfile({ workout_plan: plan });
  days.clear();
  const last = addDays(today(), 13);
  for (let next = today(); next <= last; next = addDays(next, 1)) {
    if (next === date) continue;
    const day = await getDay(next);
    if (!day.updated_at || day.workout.title !== title || didSomething(day.workout)) continue;
    await updateDay(next, ({ workout }) => {
      const before = workout.exercises;
      const list = planned.exercises.map((exercise) => before.find((item) => item.exercise_id === exercise.exercise_id) ?? workoutOfPlan(plan, { exercises: [exercise] }).exercises[0]);
      // What was moved here from another day stays
      workout.exercises = [...list, ...before.filter((item) => item.moved_from && !list.includes(item))];
    });
  }
}

// ---- The plan itself: the workouts of every week, the meals and the menu ----

// The days of this week that passed keep the workout they had, so a new plan never changes what was
async function keepPast() {
  const isKept = (date) => state.history.find((row) => row.date === date)?.workout?.type;
  const past = planDays(weekStart(today()), state.profile.start_date).filter((date) => date < today() && !isKept(date));
  await Promise.all(past.map((date) => updateDay(date, () => {})));
}

// mutate: gets a copy of the whole workout plan. Days from today on that were already saved follow it,
// unless something was done or changed in them.
export async function editWorkoutPlan(mutate) {
  const plan = structuredClone(state.profile.workout_plan);
  mutate(plan);
  await keepPast();
  const before = state.profile.workout_plan;
  await saveProfile({ workout_plan: plan });
  days.clear();
  await Promise.all(Array.from({ length: 14 }, async (_, index) => {
    const date = addDays(today(), index);
    const { workout, updated_at: isSaved } = await getDay(date);
    if (!isSaved || didSomething(workout) || workout.replaced || workout.skipped) return;
    // A day that was swapped with another one stays swapped
    if (workout.title !== (workoutForDate(before, date) ?? {}).title) return;
    await updateDay(date, (day) => { day.workout = workoutForDate(plan, date) ?? {}; });
  }));
}

const inMenu = ({ id, name, calories, protein }) => ({ id, name, calories, protein });

// pick: gets a meal of today's menu that was not eaten yet, and returns another one or nothing
async function changeTodaysMenu(pick) {
  days.delete(today());
  const { updated_at: isSaved } = await getDay(today());
  if (!isSaved) return;
  await updateDay(today(), (day) => {
    for (const { id: slot } of SLOTS) {
      if (day.food_log.some((entry) => entry.slot === slot)) continue;
      const meal = pick(slot, day.menu[slot]);
      if (meal) day.menu[slot] = inMenu(meal);
    }
  });
}

// A new menu from today on. The days of this week that passed stay as they were.
export async function rebuildMenu() {
  const { menu_plan: before } = state.profile;
  const start = weekStart(today());
  const past = Object.fromEntries(Object.entries(before).filter(([week]) => week < start));
  const { profile, meals } = state;
  const targets = { calories: profile.calorie_target - coffeeReserve(profile.drinks), protein: profile.protein_target };
  const plan = planWeeks(past, meals, targets, today());
  if (!plan[start]) throw new Error('No meals for a menu');
  if (before[start]) plan[start] = plan[start].map((day, index) => (index < weekday(today()) ? before[start][index] : day));
  await saveProfile({ menu_plan: plan });
  days.clear();
  const menu = menuForDate(plan, meals, today());
  await changeTodaysMenu((slot) => menu[slot]);
}

const byName = (meals) => meals.sort((a, b) => a.name.localeCompare(b.name, 'he'));

// id: null for a new meal
export async function saveMeal(id, fields) {
  const query = id ? supabase.from('meals').update(fields).eq('id', id) : supabase.from('meals').insert({ ...fields, source: 'ai' });
  const meal = check(await hold(query.select().single()));
  state.meals = byName([...state.meals.filter((other) => other.id !== meal.id), meal]);
  days.clear();
  if (id) await changeTodaysMenu((slot, current) => current?.id === id && meal);
  return meal;
}

// In the menu, the meal with the closest calories comes instead of it. Returns false for the last meal of its type.
export async function deleteMeal(meal) {
  const far = (other) => Math.abs(other.calories - meal.calories);
  const [instead] = state.meals.filter((other) => other.meal_type === meal.meal_type && other.id !== meal.id && isAutomatic(other)).sort((a, b) => far(a) - far(b));
  if (!instead) return false;
  const swap = (day) => Object.fromEntries(Object.entries(day).map(([slot, id]) => [slot, id === meal.id ? instead.id : id]));
  const { menu_plan: plan } = state.profile;
  await saveProfile({ menu_plan: Object.fromEntries(Object.entries(plan).map(([week, list]) => [week, list.map(swap)])) });
  await changeTodaysMenu((slot, current) => current?.id === meal.id && instead);
  check(await hold(supabase.from('meals').delete().eq('id', meal.id)));
  state.meals = state.meals.filter((other) => other.id !== meal.id);
  days.clear();
  return true;
}

// Another way of eating brings other meals from the bank
export async function changeDiet(changes) {
  await saveProfile(changes);
  state.meals = check(await supabase.from('meals').select('*').order('name')).filter((meal) => suits(state.profile, meal));
}

// ---- Files: private, shown only with a signed link that expires ----

async function upload(path, blob, contentType) {
  check(await hold(supabase.storage.from(BUCKET).upload(path, blob, { contentType })));
  return path;
}

export const uploadPhoto = (blob) => upload(`${state.userId}/photos/${crypto.randomUUID()}.jpg`, blob, 'image/jpeg');
export const uploadVoice = (blob) => upload(`${state.userId}/voice/${crypto.randomUUID()}.wav`, blob, 'audio/wav');

export const removeFile = (path) => supabase.storage.from(BUCKET).remove([path]);

export async function photoUrl(path) {
  return check(await supabase.storage.from(BUCKET).createSignedUrl(path, 3600)).signedUrl;
}


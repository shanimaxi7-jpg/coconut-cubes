// Reading and saving. Row Level Security limits every call to the signed-in user.
import { supabase } from './supabase.js';
import { menuForDate, planWeeks, today, workoutForDate } from './calc.js';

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
  Object.assign(state, { profile, meals, history, exercises, loaded: true });
}

// Weights and past workouts, newest first
async function loadHistory() {
  return supabase.from('days').select('date, weight, workout').order('date', { ascending: false }).limit(400).then(check);
}

export async function saveProfile(changes) {
  state.profile = check(await supabase.from('profile').update(changes).eq('user_id', state.userId).select().single());
}

// Runs once at a time, so two screens cannot build two different menus
export function ensureWeeks() {
  weekPromise ??= buildMissingWeeks().finally(() => { weekPromise = null; });
  return weekPromise;
}

async function buildMissingWeeks() {
  const { profile, meals } = state;
  const targets = { calories: profile.calorie_target, protein: profile.protein_target };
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
    workout: workoutForDate(state.profile.workout_plan, state.history, date) ?? {},
    weight: null,
    updated_at: null,
  };
}

// A saved row can exist before its menu or workout was filled in, for example after a weigh-in
function completeDay(row) {
  const empty = emptyDay(row.date);
  return {
    ...row,
    menu: Object.keys(row.menu).length ? row.menu : empty.menu,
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
export async function updateDay(date, change) {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const current = await getDay(date, { fresh: attempt > 0 });
    const next = structuredClone(current);
    change(next);
    const fields = { menu: next.menu, food_log: next.food_log, workout: next.workout, weight: next.weight };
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

function remember({ date, weight, workout }) {
  state.history = [{ date, weight, workout }, ...state.history.filter((row) => row.date !== date)]
    .sort((a, b) => b.date.localeCompare(a.date));
}

export const weights = () => state.history.filter((row) => row.weight !== null).map(({ date, weight }) => ({ date, weight })).reverse();
export const currentWeight = () => weights().at(-1)?.weight ?? state.profile.start_weight;

export const saveWeight = (date, weight) => updateDay(date, (day) => { day.weight = weight; });

// ---- Photos: private, shown only with a signed link that expires ----

export async function uploadPhoto(blob) {
  const path = `${state.userId}/photos/${crypto.randomUUID()}.jpg`;
  check(await supabase.storage.from(BUCKET).upload(path, blob, { contentType: 'image/jpeg' }));
  return path;
}

export const removePhoto = (path) => supabase.storage.from(BUCKET).remove([path]);

export async function photoUrl(path) {
  return check(await supabase.storage.from(BUCKET).createSignedUrl(path, 3600)).signedUrl;
}


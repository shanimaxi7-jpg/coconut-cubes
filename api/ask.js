// The only server function. It exists so the Gemini key never reaches the browser.
// It returns estimates and suggestions as JSON. Saving happens in the browser, after approval.
import { readFileSync } from 'node:fs';
import { addDays, today, menuForDate, workoutForDate } from '../js/calc.js';
import { hasDairy, readChat, readEstimate, readPurchase, readSuggestion, readSweet, readTranscript } from './_answer.js';
import { caloriesForMeal, caloriesLeft, describeDay, describeExercises, describeKitchen, describeRules } from './_context.js';
import { CALORIES_RETRY, DAIRY_RETRY, FINAL_ANSWER_RULE, NO_QUESTION_RULE, SCHEMAS, promptFor } from './_prompt.js';

const SUPABASE_URL = 'https://gnaxchyykudlgqgndyne.supabase.co';
const SUPABASE_KEY = 'sb_publishable_tBzzuOf0NTILpjjMRwPqaw_UJ-fCgLh';

// Prices in dollars per million tokens. The photo model has its price from 1.1.2027.
const LITE = { id: 'gemini-3.5-flash-lite', input: 0.3, output: 2.5 };
const PHOTO = { id: 'gemini-3.8-flash', input: 1.5, output: 7.5 };
const ACTIONS = { estimate_text: LITE, estimate_photo: PHOTO, suggest_meal: LITE, sweet: LITE, chat: LITE, transcribe: LITE, read_purchase: PHOTO };
// A long receipt has many lines
const LONG = { read_purchase: { tokens: 12000, seconds: 65 } };
const MAX_PHOTOS = 4;
// Above the real rate, so that VAT and changes in the rate stay inside the budget
const ILS_PER_USD = 4;
// Room for one more call, so the cap is not passed
const CALL_RESERVE_ILS = 0.1;

const MAX_TEXT = 600;
const MAX_LIST = 2500;
const MAX_ANSWER = 300;
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const CHAT_MESSAGES = 10;
const SLOT_IDS = ['breakfast', 'lunch', 'snack', 'dinner'];

const EXERCISES = JSON.parse(readFileSync(new URL('../data/exercises.json', import.meta.url), 'utf8'));

class UserError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const UNAVAILABLE = 'ה-AI לא זמין כרגע. אפשר להזין ידנית.';

export default async function handler(req, res) {
  const allowed = process.env.ALLOWED_ORIGIN;
  res.setHeader('Vary', 'Origin');
  res.setHeader('Cache-Control', 'no-store');
  if (!allowed || req.headers.origin !== allowed) return res.status(403).json({ message: 'הבקשה נדחתה.' });

  res.setHeader('Access-Control-Allow-Origin', allowed);
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Access-Control-Max-Age', '86400');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ message: 'הבקשה נדחתה.' });

  try {
    return res.status(200).json(await answer(req));
  } catch (error) {
    if (error instanceof UserError) return res.status(error.status).json({ message: error.message });
    console.error(error.message);
    return res.status(502).json({ message: UNAVAILABLE });
  }
}

async function answer(req) {
  const token = /^Bearer (\S+)$/.exec(req.headers.authorization ?? '')?.[1];
  const userId = token && await signedInUser(token);
  if (!userId) throw new UserError(401, 'צריך להיכנס מחדש לאפליקציה.');
  const cap = capOf(userId);
  if (cap === null) throw new UserError(403, 'ה-AI לא פתוח בחשבון הזה. אפשר להזין ידנית.');

  const input = readInput(req.body, userId);
  const [profile] = await readRows('/profile?select=*', token);
  if (!profile) throw new Error('No profile');
  const model = createModel(input.action, profile, token, userId, cap);

  switch (input.action) {
    case 'transcribe': return readTranscript(await model('תמלל/י את ההקלטה.', await readFile(input.filePath, token)));
    case 'read_purchase': return readPurchase(await model(input.text ? `רשימת הקניות שלה: ${input.text}` : 'קרא/י את הקנייה.', await Promise.all(input.filePath.map((path) => readFile(path, token)))), today());
    case 'suggest_meal': return suggestMeal(model, input, await readDay(profile, token));
    case 'sweet': return suggestSweet(model, await readDay(profile, token));
    case 'chat': return chat(model, input, await readDay(profile, token), token);
    default: return estimate(model, input, token);
  }
}

// Two accounts use the function, and each has its own monthly cap. Nobody else gets in.
function capOf(userId) {
  const { OWNER_USER_ID: owner, MEMBER_USER_ID: member, AI_MONTHLY_CAP_ILS: ownerCap, MEMBER_MONTHLY_CAP_ILS: memberCap } = process.env;
  if (owner && userId === owner) return Number(ownerCap);
  if (member && userId === member) return Number(memberCap);
  return null;
}

// ---- The actions ----

async function estimate(model, { text, filePath, clarification, noQuestion }, token) {
  const request = [
    text ? `תיאור: ${text}` : 'אין תיאור בכתב, יש רק תמונה.',
    clarification && `שאלת הבהרה: ${clarification.question}\nתשובה: ${clarification.answer}`,
  ].filter(Boolean).join('\n');
  const file = filePath && await readFile(filePath, token);
  return readEstimate(await model(request, file, clarification ? FINAL_ANSWER_RULE : noQuestion ? NO_QUESTION_RULE : ''), Boolean(clarification));
}

async function suggestMeal(model, { text, slot, date, quick }, data) {
  const request = [
    `המצרכים: ${text}`,
    `כמה קלוריות מתאימות לארוחה: ${caloriesForMeal(data, slot, date ?? data.now)}`,
    quick === true && 'זמן: עד 20 דקות הכנה.',
    quick === false && 'זמן: יש לה זמן לבשל.',
    describeRules(data.profile),
  ].filter(Boolean).join('\n');
  let result = readSuggestion(await model(request));
  const avoids = !data.profile.eats_dairy;
  if (avoids && result.dairy) result = readSuggestion(await model(request, null, DAIRY_RETRY));
  if (avoids && result.dairy) throw new Error('Dairy in the suggestion, twice');
  const note = result.note || (avoids && text.split(/[,\n]/).some(hasDairy) ? 'התעלמתי ממוצרי החלב שברשימה.' : '');
  return { estimated: true, meal: result.meal, note };
}

// { fallback: true } tells the browser to offer the lightest sweet from the meal bank
async function suggestSweet(model, data) {
  const left = caloriesLeft(data);
  if (left < 50) return { fallback: true };
  const request = [`נשארו היום ${left} קלוריות.`, describeRules(data.profile)].filter(Boolean).join('\n');
  const isBad = (result) => result.dairy && !data.profile.eats_dairy;
  const fits = (result) => !isBad(result) && result.item.calories <= left;
  let result = readSweet(await model(request));
  if (!fits(result)) result = readSweet(await model(request, null, isBad(result) ? DAIRY_RETRY : CALORIES_RETRY));
  return fits(result) ? { estimated: true, item: result.item } : { fallback: true };
}

async function chat(model, { text, filePath }, data, token) {
  // The browser saves the new message first, so here it is taken out of the older ones
  const earlier = data.day.chat.at(-1)?.role === 'user' ? data.day.chat.slice(0, -1) : data.day.chat;
  const messages = earlier.slice(-CHAT_MESSAGES)
    .map((message) => `${message.role === 'user' ? 'היא' : 'את/ה'}: ${message.text || '(תמונה)'}`).join('\n');
  const request = [
    describeDay(data, EXERCISES), describeKitchen(data.profile), describeExercises(EXERCISES),
    messages && `ההודעות האחרונות:\n${messages}`,
    `ההודעה החדשה שלה: ${text || 'צירפתי תמונה.'}`,
  ].filter(Boolean).join('\n\n');
  const file = filePath && await readFile(filePath, token);
  let result = readChat(await model(request, file), data.now, EXERCISES);
  const avoids = !data.profile.eats_dairy;
  if (avoids && result.dairy) result = readChat(await model(request, file, DAIRY_RETRY), data.now, EXERCISES);
  if (avoids && result.dairy) throw new Error('Dairy in the proposed change, twice');
  return { text: result.text, changes: result.changes };
}

// ---- Input ----

function readInput(body, userId) {
  const { action, text = '', photo_path: photoPath = null, photo_paths: photoPaths = null, voice_path: voicePath = null, clarification = null, slot = null, date = null, quick = null, no_question: noQuestion = false } = body ?? {};
  const bad = new UserError(400, 'הבקשה לא תקינה.');
  if (typeof action !== 'string' || !Object.hasOwn(ACTIONS, action) || typeof text !== 'string' || text.length > (action === 'read_purchase' ? MAX_LIST : MAX_TEXT)) throw bad;
  if (photoPath !== null && !isOwnFile(photoPath, userId, 'photos', 'jpg')) throw bad;
  if (voicePath !== null && !isOwnFile(voicePath, userId, 'voice', 'wav')) throw bad;

  const needsText = action === 'estimate_text' || action === 'suggest_meal' || (action === 'chat' && !photoPath);
  if (needsText && !text.trim()) throw bad;
  if (action === 'estimate_photo' && !photoPath) throw bad;
  if (action === 'transcribe' && !voicePath) throw bad;
  if (action === 'read_purchase' && !(Array.isArray(photoPaths) && photoPaths.length > 0 && photoPaths.length <= MAX_PHOTOS && photoPaths.every((path) => isOwnFile(path, userId, 'photos', 'jpg')))) throw bad;
  if (action === 'suggest_meal' && !SLOT_IDS.includes(slot)) throw bad;
  if (date !== null && !/^\d{4}-\d\d-\d\d$/.test(date)) throw bad;
  if (clarification) {
    const { question, answer: reply } = clarification;
    if (typeof question !== 'string' || typeof reply !== 'string' || question.length > MAX_ANSWER || reply.length > MAX_ANSWER) throw bad;
  }
  const filePath = { estimate_photo: photoPath, chat: photoPath, transcribe: voicePath, read_purchase: photoPaths }[action] ?? null;
  return { action, text: text.trim(), filePath, clarification, slot, date, quick, noQuestion: noQuestion === true };
}

const UUID = '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}';
const isOwnFile = (path, userId, folder, extension) =>
  typeof path === 'string' && path.startsWith(`${userId}/`) && new RegExp(`^${UUID}/${folder}/${UUID}\\.${extension}$`).test(path);

// ---- Supabase, always with the user's own login, so Row Level Security applies here too ----

const supabase = (path, token, options = {}) => fetch(`${SUPABASE_URL}${path}`, {
  ...options,
  headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${token}`, ...options.headers },
  signal: AbortSignal.timeout(10_000),
});

async function signedInUser(token) {
  const response = await supabase('/auth/v1/user', token);
  return response.ok ? (await response.json()).id : null;
}

async function readRows(path, token) {
  const response = await supabase(`/rest/v1${path}`, token);
  if (!response.ok) throw new Error(`Reading data failed: ${response.status}`);
  return response.json();
}

async function readDay(profile, token) {
  const now = today();
  const [rows, meals] = await Promise.all([
    readRows(`/days?select=date,menu,food_log,workout,activities,chat&date=gte.${addDays(now, -7)}&date=lte.${addDays(now, 1)}&order=date.desc`, token),
    readRows('/meals?select=id,name,calories,protein', token),
  ]);
  const saved = rows.find((row) => row.date === now);
  const day = {
    food_log: saved?.food_log ?? [],
    chat: saved?.chat ?? [],
    activities: saved?.activities ?? {},
    menu: Object.keys(saved?.menu ?? {}).length ? saved.menu : menuForDate(profile.menu_plan, meals, now),
    workout: saved?.workout?.type ? saved.workout : workoutForDate(profile.workout_plan, now),
  };
  const tomorrow = rows.find((row) => row.date > now)?.workout;
  return {
    profile, day, meals, now,
    history: rows.filter((row) => row.date <= now),
    tomorrowWorkout: tomorrow?.type ? tomorrow : workoutForDate(profile.workout_plan, addDays(now, 1)),
  };
}

async function readFile(path, token) {
  const response = await supabase(`/storage/v1/object/authenticated/private-uploads/${path}`, token);
  if (!response.ok) throw new Error(`Reading the file failed: ${response.status}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.length > MAX_FILE_BYTES) throw new UserError(413, 'הקובץ גדול מדי. אפשר לכתוב במקום.');
  return { mimeType: path.endsWith('.wav') ? 'audio/wav' : 'image/jpeg', data: bytes.toString('base64') };
}

// ---- Gemini, with the monthly cap ----

// Returns a function that asks the model once. Every call is checked against the cap and added to it.
function createModel(action, profile, token, userId, cap) {
  const month = today().slice(0, 7);
  let spent = profile.ai_usage.month === month ? Number(profile.ai_usage.cost_ils) || 0 : 0;

  return async (request, file = null, extraRule = '') => {
    if (!(spent + CALL_RESERVE_ILS <= cap)) throw new UserError(429, 'הגעת לתקרת התשלום החודשית ל-AI. אפשר להזין ידנית.');
    const response = await askGemini(action, promptFor(action, profile) + extraRule, request, file);
    spent += callCost(action, response.usageMetadata);
    await saveUsage({ month, cost_ils: Number(spent.toFixed(5)) }, token, userId);
    const text = (response.candidates?.[0]?.content?.parts ?? []).filter((part) => !part.thought).map((part) => part.text ?? '').join('');
    return JSON.parse(text);
  };
}

async function saveUsage(usage, token, userId) {
  const response = await supabase(`/rest/v1/profile?user_id=eq.${userId}`, token, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
    body: JSON.stringify({ ai_usage: usage }),
  });
  if (!response.ok) throw new Error(`Saving usage failed: ${response.status}`);
}

async function askGemini(action, rules, request, file) {
  const parts = [{ text: request }];
  if (file) parts.unshift(...[file].flat().map((inlineData) => ({ inlineData })));
  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${ACTIONS[action].id}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: rules }] },
      contents: [{ role: 'user', parts }],
      generationConfig: {
        responseMimeType: 'application/json',
        responseSchema: SCHEMAS[action],
        maxOutputTokens: LONG[action]?.tokens ?? 4000,
        thinkingConfig: { thinkingLevel: 'low' },
      },
    }),
    signal: AbortSignal.timeout((LONG[action]?.seconds ?? 35) * 1000),
  });
  // The prepaid balance at Google has its own limit, and it can end before the cap of the app
  if (response.status === 402) throw new UserError(402, 'נגמרה היתרה ששולמה מראש ל-Gemini. אפשר לטעון אותה ב-Google AI Studio, ובינתיים להזין ידנית.');
  if (!response.ok) throw new Error(`Gemini ${response.status}`);
  return response.json();
}

function callCost(action, usage = {}) {
  const model = ACTIONS[action];
  const output = (usage.candidatesTokenCount ?? 0) + (usage.thoughtsTokenCount ?? 0);
  return (((usage.promptTokenCount ?? 0) * model.input + output * model.output) / 1_000_000) * ILS_PER_USD;
}

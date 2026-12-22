// The only server function. It exists so the Gemini key never reaches the browser.
// It estimates food and returns JSON. Saving happens in the browser, after approval.
import { ESTIMATE_PROMPT, ESTIMATE_SCHEMA, FINAL_ANSWER_RULE } from './_prompt.js';

const SUPABASE_URL = 'https://gnaxchyykudlgqgndyne.supabase.co';
const SUPABASE_KEY = 'sb_publishable_tBzzuOf0NTILpjjMRwPqaw_UJ-fCgLh';

// Prices in dollars per million tokens. The photo model has its price from 1.1.2027.
const MODELS = {
  estimate_text: { id: 'gemini-3.5-flash-lite', input: 0.3, output: 2.5 },
  estimate_photo: { id: 'gemini-3.8-flash', input: 1.5, output: 7.5 },
};
// Above the real rate, so that VAT and changes in the rate stay inside the budget
const ILS_PER_USD = 4;
// Room for one more call, so the cap is not passed
const CALL_RESERVE_ILS = 0.1;

const MAX_TEXT = 600;
const MAX_ANSWER = 300;
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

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
  if (!userId || userId !== process.env.OWNER_USER_ID) throw new UserError(401, 'צריך להיכנס מחדש לאפליקציה.');

  const input = readInput(req.body, userId);
  const usage = await monthlyUsage(token);
  const cap = Number(process.env.AI_MONTHLY_CAP_ILS);
  if (!(usage.cost_ils + CALL_RESERVE_ILS <= cap)) throw new UserError(429, 'הגעת לתקרת התשלום החודשית ל-AI. אפשר להזין ידנית.');

  const photo = input.photoPath && await readPhoto(input.photoPath, token);
  const response = await askGemini(input, photo);
  await saveUsage(token, userId, usage, callCost(input.action, response.usageMetadata));
  return readEstimate(response, Boolean(input.clarification));
}

// ---- Input ----

function readInput(body, userId) {
  const { action, text = '', photo_path: photoPath = null, clarification = null } = body ?? {};
  const bad = new UserError(400, 'הבקשה לא תקינה.');
  if (!Object.hasOwn(MODELS, action) || typeof text !== 'string' || text.length > MAX_TEXT) throw bad;
  if (action === 'estimate_text' && !text.trim()) throw bad;
  if (action === 'estimate_photo' && !isOwnPhoto(photoPath, userId)) throw bad;
  if (clarification) {
    const { question, answer: reply } = clarification;
    if (typeof question !== 'string' || typeof reply !== 'string' || question.length > MAX_ANSWER || reply.length > MAX_ANSWER) throw bad;
  }
  return { action, text: text.trim(), photoPath: action === 'estimate_photo' ? photoPath : null, clarification };
}

const isOwnPhoto = (path, userId) =>
  typeof path === 'string' && path.startsWith(`${userId}/photos/`) && /^[0-9a-f-]{36}\/photos\/[0-9a-f-]{36}\.jpg$/.test(path);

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

async function monthlyUsage(token) {
  const response = await supabase('/rest/v1/profile?select=ai_usage', token);
  if (!response.ok) throw new Error(`Reading usage failed: ${response.status}`);
  const [profile] = await response.json();
  if (!profile) throw new Error('No profile');
  const month = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' }).slice(0, 7);
  const saved = profile.ai_usage;
  return saved.month === month ? { month, cost_ils: Number(saved.cost_ils) || 0 } : { month, cost_ils: 0 };
}

async function saveUsage(token, userId, usage, cost) {
  const response = await supabase(`/rest/v1/profile?user_id=eq.${userId}`, token, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
    body: JSON.stringify({ ai_usage: { month: usage.month, cost_ils: Number((usage.cost_ils + cost).toFixed(5)) } }),
  });
  if (!response.ok) throw new Error(`Saving usage failed: ${response.status}`);
}

async function readPhoto(path, token) {
  const response = await supabase(`/storage/v1/object/authenticated/private-uploads/${path}`, token);
  if (!response.ok) throw new Error(`Reading the photo failed: ${response.status}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.length > MAX_PHOTO_BYTES) throw new UserError(413, 'התמונה גדולה מדי. אפשר לכתוב מה אכלת.');
  return bytes.toString('base64');
}

// ---- Gemini ----

async function askGemini({ action, text, clarification }, photo) {
  const lines = [
    text ? `תיאור: ${text}` : 'אין תיאור בכתב, יש רק תמונה.',
    clarification && `שאלת הבהרה: ${clarification.question}\nתשובה: ${clarification.answer}`,
  ].filter(Boolean);
  const parts = [{ text: lines.join('\n') }];
  if (photo) parts.unshift({ inlineData: { mimeType: 'image/jpeg', data: photo } });

  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODELS[action].id}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: ESTIMATE_PROMPT + (clarification ? FINAL_ANSWER_RULE : '') }] },
      contents: [{ role: 'user', parts }],
      generationConfig: {
        responseMimeType: 'application/json',
        responseSchema: ESTIMATE_SCHEMA,
        maxOutputTokens: 4000,
        thinkingConfig: { thinkingLevel: 'low' },
      },
    }),
    signal: AbortSignal.timeout(35_000),
  });
  if (!response.ok) throw new Error(`Gemini ${response.status}`);
  return response.json();
}

function callCost(action, usage = {}) {
  const model = MODELS[action];
  const output = (usage.candidatesTokenCount ?? 0) + (usage.thoughtsTokenCount ?? 0);
  return (((usage.promptTokenCount ?? 0) * model.input + output * model.output) / 1_000_000) * ILS_PER_USD;
}

// Nothing from the model is used before its structure is checked
function readEstimate(response, mustAnswer) {
  const text = (response.candidates?.[0]?.content?.parts ?? []).filter((part) => !part.thought).map((part) => part.text ?? '').join('');
  const result = JSON.parse(text);
  if (result.status === 'question' && !mustAnswer && typeof result.question === 'string' && result.question.trim()) {
    return { question: result.question.trim().slice(0, MAX_ANSWER) };
  }
  const whole = (value, max) => Number.isFinite(value) && value >= 0 && value <= max;
  const items = Array.isArray(result.items) ? result.items : [];
  const valid = items.length > 0 && items.length <= 20 && items.every((item) =>
    typeof item?.name === 'string' && item.name.trim() && typeof item.amount === 'string' && whole(item.calories, 5000) && whole(item.protein, 500));
  if (!valid) throw new Error('The estimate has the wrong structure');
  return {
    estimated: true,
    items: items.map((item) => ({
      name: item.name.trim().slice(0, 120), amount: item.amount.trim().slice(0, 60),
      calories: Math.round(item.calories), protein: Math.round(item.protein),
    })),
  };
}

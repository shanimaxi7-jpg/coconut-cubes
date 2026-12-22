// Stage 1: sends one fixed test sentence to Gemini and takes no input.
const MODEL = 'gemini-3.5-flash-lite';
let lastOkAt = 0;

export default async function handler(req, res) {
  const allowed = process.env.ALLOWED_ORIGIN;
  res.setHeader('Vary', 'Origin');
  res.setHeader('Cache-Control', 'no-store');
  if (!allowed || req.headers.origin !== allowed) return res.status(403).json({ ok: false, message: 'הבקשה נדחתה' });

  res.setHeader('Access-Control-Allow-Origin', allowed);
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ ok: false, message: 'הבקשה נדחתה' });

  // One paid call a minute is enough for a status page
  if (Date.now() - lastOkAt < 60_000) return res.status(200).json({ ok: true });

  try {
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
      body: JSON.stringify({ contents: [{ parts: [{ text: 'ענה במילה אחת: עובד' }] }] }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok) throw new Error(`Gemini ${response.status}`);
    const data = await response.json();
    if (!data.candidates?.[0]?.content?.parts?.some((part) => part.text)) throw new Error('Gemini returned no text');
    lastOkAt = Date.now();
    return res.status(200).json({ ok: true });
  } catch (error) {
    console.error(error.message);
    return res.status(502).json({ ok: false, message: 'ה-AI לא זמין כרגע' });
  }
}

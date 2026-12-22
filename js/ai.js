import { supabase } from './supabase.js';
import { hold } from './update.js';

const API_URL = 'https://coconut-cubes.vercel.app/api/ask';

// Throws an Error whose message can be shown on the screen
export const askAi = (action, input) => hold(ask(action, input));

async function ask(action, input) {
  const { data } = await supabase.auth.getSession();
  let response;
  try {
    response = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session?.access_token}` },
      body: JSON.stringify({ action, ...input }),
      signal: AbortSignal.timeout(80_000),
    });
  } catch {
    throw new Error(navigator.onLine ? 'ה-AI לא זמין כרגע. אפשר להזין ידנית.' : 'אין חיבור לאינטרנט. אפשר לנסות שוב כשיהיה חיבור.');
  }
  const body = await response.json().catch(() => null);
  if (!response.ok || !body) throw new Error(body?.message ?? 'ה-AI לא זמין כרגע. אפשר להזין ידנית.');
  return body;
}

// A smaller picture uploads faster and costs less
export async function shrinkPhoto(file, maxWidth = 1600) {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const scale = Math.min(1, maxWidth / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(image.naturalWidth * scale);
    canvas.height = Math.round(image.naturalHeight * scale);
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((resolve) => { canvas.toBlob(resolve, 'image/jpeg', 0.82); });
    if (!blob) throw new Error('empty image');
    return blob;
  } finally {
    URL.revokeObjectURL(url);
  }
}

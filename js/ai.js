const API_URL = 'https://coconut-cubes.vercel.app/api/ask';

export async function pingAi() {
  const response = await fetch(API_URL, { method: 'POST' });
  const body = await response.json();
  return response.ok && body.ok === true;
}

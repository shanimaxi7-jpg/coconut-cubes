import { SUPABASE_URL, SUPABASE_KEY } from './supabase.js';
import { pingAi } from './ai.js';

function show(id, ok) {
  const el = document.getElementById(id);
  el.textContent = ok ? '✓ עובד' : '✗ לא עובד';
  el.className = ok ? 'ok' : 'bad';
}

// Without a login the database must answer "permission denied" (42501), never rows
async function databaseIsUpAndLocked() {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/profile?select=user_id`, { headers: { apikey: SUPABASE_KEY } });
  return (await response.json()).code === '42501';
}

show('site', true);
databaseIsUpAndLocked().then((ok) => show('db', ok), () => show('db', false));
pingAi().then((ok) => show('ai', ok), () => show('ai', false));

import { isCoco } from './account.js';

// The publishable key is meant for the browser. Row Level Security protects the data.
const SUPABASE_URL = 'https://gnaxchyykudlgqgndyne.supabase.co';
const SUPABASE_KEY = 'sb_publishable_tBzzuOf0NTILpjjMRwPqaw_UJ-fCgLh';

export const supabase = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, isCoco ? { auth: { storageKey: 'coco-login' } } : undefined);

// Changes a password without touching the login of the page. Returns the error, if there is one.
export async function replacePassword(email, from, to) {
  const once = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { storageKey: 'once', persistSession: false, autoRefreshToken: false } });
  const { error } = await once.auth.signInWithPassword({ email, password: from });
  return error ?? (await once.auth.updateUser({ password: to })).error;
}

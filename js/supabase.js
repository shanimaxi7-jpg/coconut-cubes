// The publishable key is meant for the browser. Row Level Security protects the data.
const SUPABASE_URL = 'https://gnaxchyykudlgqgndyne.supabase.co';
const SUPABASE_KEY = 'sb_publishable_tBzzuOf0NTILpjjMRwPqaw_UJ-fCgLh';

// There is one user, so the login screen asks only for a password. This is not a real mailbox.
export const LOGIN_EMAIL = 'kokus@example.com';

export const supabase = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

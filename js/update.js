// Loads a new version of the app by itself: when it opens, when it returns from the background
// and when moving between screens. It waits while something is being typed, recorded or saved.

const CHECK_EVERY = 60_000;
let lastCheck = 0;
let newVersion = null;
let working = 0;
const edited = new Set();
const drafts = [];

// Counts work that a reload would interrupt
export async function hold(promise) {
  working += 1;
  try { return await promise; } finally { working -= 1; }
}

// hasDraft: returns true while a screen remembers text that is not on the page now
export const keepDraft = (hasDraft) => drafts.push(hasDraft);

const isEditing = () => [...edited].some((el) => {
  if (!el.isConnected) edited.delete(el);
  return el.isConnected && !(el.tagName === 'TEXTAREA' && !el.value.trim());
});
const canReload = () => !working && !isEditing() && !drafts.some((hasDraft) => hasDraft())
  && !document.querySelector('dialog, .recording, .attached:not([hidden])');

// GitHub Pages gives every file the time of the last upload, so the page itself tells its version
async function findNewVersion() {
  if (Date.now() - lastCheck < CHECK_EVERY) return;
  lastCheck = Date.now();
  try {
    const response = await fetch('./', { method: 'HEAD', cache: 'no-store' });
    const live = response.ok && Date.parse(response.headers.get('last-modified'));
    if (live && live > Date.parse(document.lastModified)) newVersion = String(live);
  } catch {
    // No connection. The next check will find it.
  }
}

async function update() {
  await findNewVersion();
  // Once for each version, so a slow server can never cause endless reloading
  if (!newVersion || !canReload() || sessionStorage.getItem('updated-to') === newVersion) return;
  sessionStorage.setItem('updated-to', newVersion);
  location.reload();
}

export function startUpdates() {
  document.addEventListener('input', (event) => { if (event.target.matches('input:not([type="checkbox"], [type="file"]), textarea')) edited.add(event.target); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) update(); });
  addEventListener('pageshow', update);
  addEventListener('hashchange', update);
  update();
}

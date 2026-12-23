// Login, and moving between the screens
import { supabase } from './supabase.js';
import { ensureWeeks, forget, loadAll, state } from './data.js';
import { today } from './calc.js';
import { h, icon } from './ui.js';
import { endSplash } from './splash.js';
import { startUpdates } from './update.js';
import { renderLogin, renderFirstWeight } from './screens/login.js';
import { renderToday } from './screens/today.js';
import { celebrateYesterday } from './screens/finish.js';
import { renderMenu } from './screens/menu.js';
import { renderWorkouts } from './screens/workouts.js';
import { renderProgress } from './screens/progress.js';
import { renderKitchen } from './screens/kitchen.js';
import { renderSettings } from './screens/settings.js';
import { renderChat } from './screens/chat.js';

const SCREENS = [
  { id: 'today', name: 'היום שלי', icon: 'home', render: renderToday },
  { id: 'menu', name: 'תפריט', icon: 'menu', render: renderMenu },
  { id: 'kitchen', name: 'המטבח', icon: 'fridge', render: renderKitchen },
  { id: 'workouts', name: 'אימונים', icon: 'dumbbell', render: renderWorkouts },
  { id: 'progress', name: 'התקדמות', icon: 'chart', render: renderProgress },
];

// The chat opens from its own round button and not from the bar
const CHAT = { id: 'chat', render: renderChat };
// The settings open from the top of every screen
const SETTINGS = { id: 'settings', render: renderSettings };

const root = document.getElementById('screen');
const nav = document.getElementById('nav');
const chatLink = document.getElementById('chat-link');
chatLink.append(icon('chat'));
let shownDate = null;
let turn = 0;

function show(content) {
  root.replaceChildren(...[content].flat());
  endSplash();
}

function showNav(activeId) {
  nav.hidden = !activeId;
  chatLink.hidden = !activeId || activeId === CHAT.id;
  document.body.classList.toggle('with-nav', Boolean(activeId));
  document.body.classList.toggle('in-kitchen', activeId === 'kitchen');
  nav.replaceChildren(...SCREENS.map((screen) =>
    h('a', { href: `#${screen.id}`, 'aria-current': screen.id === activeId ? 'page' : null }, icon(screen.icon), h('span', {}, screen.name))));
}

async function showScreen({ moveFocus = false } = {}) {
  const mine = turn += 1;
  if (!state.loaded) return;
  if (!state.profile?.start_weight) {
    showNav(null);
    show(renderFirstWeight(() => { location.hash = 'today'; showScreen(); }));
    return;
  }
  const screen = [...SCREENS, CHAT, SETTINGS].find((item) => `#${item.id}` === location.hash) ?? SCREENS[0];
  showNav(screen.id);
  try {
    await ensureWeeks();
    const content = await screen.render();
    if (mine !== turn) return;
    shownDate = today();
    show(content);
    celebrateYesterday().catch(console.error);
    if (moveFocus) { if (screen !== CHAT) scrollTo(0, 0); root.focus({ preventScroll: true }); }
  } catch (error) {
    console.error(error);
    if (mine === turn) show(loadError(showScreen));
  }
}

const loadError = (retry) => h('div', { class: 'card stack center' },
  h('p', {}, 'לא הצלחתי לטעון את הנתונים. בדקי את החיבור לאינטרנט.'),
  h('button', { type: 'button', class: 'btn', onClick: () => retry() }, 'ניסיון נוסף'));

async function start(session) {
  try {
    await loadAll(session.user.id);
    await showScreen();
  } catch (error) {
    console.error(error);
    show(loadError(() => start(session)));
  }
}

supabase.auth.onAuthStateChange((event, session) => {
  // Supabase asks not to wait for its own calls inside this callback
  setTimeout(() => {
    if (!session) {
      forget();
      turn += 1;
      showNav(null);
      show(renderLogin());
    } else if (state.userId !== session.user.id) {
      state.userId = session.user.id;
      start(session);
    }
  }, 0);
});

startUpdates();

addEventListener('hashchange', () => showScreen({ moveFocus: true }));

// The phone keeps the page open overnight, so a new day needs a new screen
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && shownDate && shownDate !== today() && !document.querySelector('dialog')) showScreen();
});

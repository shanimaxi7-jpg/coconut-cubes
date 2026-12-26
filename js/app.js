// Login, and moving between the screens
import { supabase } from './supabase.js';
import { ensureWeeks, forget, loadAll, state } from './data.js';
import { today } from './calc.js';
import { busy, h, icon, sayWhatIsMissing, setScreenBack } from './ui.js';
import { endSplash } from './splash.js';
import { startUpdates } from './update.js';
import { followKeyboard, followTouch } from './keyboard.js';
import { renderLogin, renderFirstWeight } from './screens/login.js';
import { renderToday } from './screens/today.js';
import { celebrateYesterday } from './screens/finish.js';
import { renderMenu } from './screens/menu.js';
import { renderWorkouts } from './screens/workouts.js';
import { renderProgress } from './screens/progress.js';
import { renderKitchen } from './screens/kitchen.js';
import { renderShopping } from './screens/shopping.js';
import { openAdd } from './screens/add.js';
import { renderSettings } from './screens/settings.js';
import { renderChat } from './screens/chat.js';

followKeyboard();
followTouch();
sayWhatIsMissing();

const SCREENS = [
  { id: 'today', bar: 'today', render: renderToday },
  { id: 'menu', bar: 'menu', render: renderMenu },
  { id: 'kitchen', bar: 'menu', render: () => renderKitchen(0) },
  { id: 'pantry', bar: 'menu', render: () => renderKitchen(1) },
  { id: 'shopping', bar: 'menu', render: renderShopping },
  { id: 'workouts', bar: 'workouts', render: renderWorkouts },
  { id: 'progress', bar: 'progress', render: renderProgress },
];

// The bar at the bottom. The button in its middle adds food or a drink from every screen.
const BAR = [
  { id: 'today', name: 'היום שלי', icon: 'home' },
  { id: 'menu', name: 'תזונה', icon: 'menu' },
  { id: 'add', name: 'הוספה', icon: 'plus' },
  { id: 'workouts', name: 'אימונים', icon: 'dumbbell' },
  { id: 'progress', name: 'מעקב', icon: 'chart' },
];

// The chat opens from its own round button and not from the bar
const CHAT = { id: 'chat', render: renderChat };
// The settings open from the top of every screen
const SETTINGS = { id: 'settings', render: renderSettings };

const findScreen = () => [...SCREENS, CHAT, SETTINGS].find((item) => `#${item.id}` === location.hash) ?? SCREENS[0];

const root = document.getElementById('screen');
const nav = document.getElementById('nav');
const chatLink = document.getElementById('chat-link');
chatLink.append(icon('chat'));
// The screens on the way to this one, when it was opened from another screen and not from the bar
let trail = [];
let here = null;
let fromBar = null;
let isGoingBack = false;
let shownDate = null;
let turn = 0;

function show(content) {
  root.replaceChildren(...[content].flat());
  endSplash();
}

// After something was added, the screens that show food are drawn again
const afterAdding = () => { if (['today', 'menu'].includes(findScreen().bar)) showScreen(); };

function showNav(activeId) {
  nav.hidden = !activeId;
  chatLink.hidden = !activeId || activeId === CHAT.id;
  document.body.classList.toggle('with-nav', Boolean(activeId));
  document.body.classList.toggle('in-kitchen', ['kitchen', 'pantry'].includes(activeId));
  const active = SCREENS.find(({ id }) => id === activeId)?.bar;
  nav.replaceChildren(...BAR.map((item) => {
    const content = [h('span', { class: 'nav-icon' }, icon(item.icon)), h('span', {}, item.name)];
    if (item.id !== 'add') return h('a', { href: `#${item.id}`, onClick: () => { fromBar = `#${item.id}`; }, 'aria-current': item.id === active ? 'page' : null }, content);
    const button = h('button', { type: 'button', class: 'nav-add', 'aria-label': 'הוספה של אוכל או שתייה', onClick: () => busy(button, () => openAdd(afterAdding)) }, content);
    return button;
  }));
}

const barOf = (id) => SCREENS.find((screen) => screen.id === id)?.bar;

function followTrail() {
  const { id } = findScreen();
  if (fromBar === location.hash) trail = [];
  else if (isGoingBack || id === trail.at(-1)) trail.pop();
  // The tabs of the food screens are beside each other, and not one after another
  else if (here && id !== here && (barOf(id) !== barOf(here) || !barOf(id))) trail.push(here);
  fromBar = null;
  isGoingBack = false;
  here = id;
  // The chat and the settings are not in the bar, so they always have a way back
  const back = trail.at(-1) ?? (barOf(id) ? null : SCREENS[0].id);
  setScreenBack(back && (() => { isGoingBack = true; location.hash = back; }));
}

async function showScreen({ moveFocus = false } = {}) {
  const mine = turn += 1;
  if (!state.loaded) return;
  if (!state.profile?.start_weight) {
    showNav(null);
    show(renderFirstWeight(() => { location.hash = 'today'; showScreen(); }));
    return;
  }
  const screen = findScreen();
  if (screen.id !== here) followTrail();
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

// Once the picture has scrolled away, the title gets a background of its own
addEventListener('scroll', () => document.body.classList.toggle('scrolled', scrollY > 24), { passive: true });

addEventListener('hashchange', () => { followTrail(); showScreen({ moveFocus: true }); });

// The phone keeps the page open overnight, so a new day needs a new screen
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && shownDate && shownDate !== today() && !document.querySelector('dialog')) showScreen();
});

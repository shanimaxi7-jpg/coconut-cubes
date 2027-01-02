// Ticking the sets of an exercise, with a rest between them. It is a help during the workout and never has to be used.
import { storeName } from '../account.js';
import { h, redraw } from '../ui.js';

export const REST = 90;
const ADD = 15;
const STORE = storeName('sets');

// What was ticked stays when the panel closes, or when the phone closes the app during the rest
function load(key) {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE));
    return saved?.key === key ? saved : { key, done: 0, restEnds: 0 };
  } catch {
    return { key, done: 0, restEnds: 0 };
  }
}
const save = (now) => { try { localStorage.setItem(STORE, JSON.stringify(now)); } catch { /* only until the panel closes */ } };
export const forgetSets = () => { try { localStorage.removeItem(STORE); } catch { /* nothing was kept */ } };

const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

// The screen stays on during the rest, where the phone allows it
let lock = null;
async function stayAwake(isOn) {
  try {
    if (isOn && !lock) lock = await navigator.wakeLock?.request('screen') ?? null;
    if (!isOn && lock) { const held = lock; lock = null; await held.release(); }
  } catch { lock = null; }
}

// key: the day and the exercise. count: gives how many sets there are now. onChange gets how many were ticked.
export function setTicks({ key, count, rest, onChange }) {
  const now = load(key);
  const ticks = h('div', { class: 'set-ticks', role: 'group', 'aria-label': 'סטים שסיימתי' });
  const time = h('strong', { role: 'timer' });
  const timer = h('div', { class: 'rest', hidden: true }, h('span', {}, 'מנוחה'), time,
    h('button', { type: 'button', class: 'pill', onClick: () => { now.restEnds += ADD * 1000; save(now); tick(); } }, `+${ADD} שניות`),
    h('button', { type: 'button', class: 'pill', onClick: () => stop() }, 'דילוג'));
  const ready = h('p', { class: 'small', role: 'status' });
  let interval = null;

  const stop = (message = '') => {
    clearInterval(interval);
    interval = null;
    now.restEnds = 0;
    save(now);
    timer.hidden = true;
    ready.textContent = message;
    stayAwake(false);
  };
  const tick = () => {
    if (interval && !timer.isConnected) { clearInterval(interval); interval = null; stayAwake(false); return; }
    const left = Math.ceil((now.restEnds - Date.now()) / 1000);
    if (left <= 0) stop(`אפשר להתחיל סט ${now.done + 1}`);
    else time.textContent = clock(left);
  };
  const run = () => {
    ready.textContent = '';
    timer.hidden = false;
    tick();
    clearInterval(interval);
    interval = setInterval(tick, 250);
    stayAwake(true);
  };
  const choose = (number) => {
    const isMore = number > now.done;
    now.done = isMore ? number : number - 1;
    if (isMore && now.done < count()) { now.restEnds = Date.now() + rest * 1000; save(now); run(); } else stop();
    draw();
  };
  const draw = () => {
    const total = Math.min(count(), 20);
    now.done = Math.min(now.done, total);
    redraw(ticks, h('span', { class: 'small' }, 'סט שסיימתי'), Array.from({ length: total }, (_, index) => {
      const isDone = index < now.done;
      return h('button', { type: 'button', class: 'set-tick', 'aria-pressed': String(isDone), 'aria-label': `סט ${index + 1}`, onClick: () => choose(index + 1) }, isDone ? '✓' : String(index + 1));
    }));
    onChange(now.done);
  };
  draw();
  if (now.restEnds > Date.now()) setTimeout(run);
  return { view: h('div', { class: 'stack small-gap' }, ticks, timer, ready), draw };
}

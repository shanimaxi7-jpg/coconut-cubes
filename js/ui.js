// Small helpers for building the page. Text always goes in as text, never as HTML.

export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props ?? {})) {
    if (value === null || value === undefined || value === false) continue;
    if (key.startsWith('on')) el.addEventListener(key.slice(2).toLowerCase(), value);
    else if (key === 'class') el.className = value;
    else if (key in el && typeof value !== 'string') el[key] = value;
    else el.setAttribute(key, value);
  }
  el.append(...children.flat(3).filter((child) => child !== null && child !== undefined && child !== false));
  return el;
}

export function svg(tag, attributes = {}, ...children) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [key, value] of Object.entries(attributes)) el.setAttribute(key, value);
  el.append(...children.flat());
  return el;
}

const ICONS = {
  home: 'M4 11 12 4l8 7v9h-5v-6H9v6H4z',
  menu: 'M7 3v7a2 2 0 0 0 4 0V3M9 12v9M17 21V3c-3 1-4 5-4 9h4',
  dumbbell: 'M3 9.500v5M6 7v10M18 7v10M21 9.500v5M6 12h12',
  chart: 'M4 20h16M6.5 20v-6h3v6M11 20V9h3v11M15.5 20V4h3v16',
  settings: 'M12 9.400a2.600 2.600 0 1 0 0 5.200 2.600 2.600 0 0 0 0-5.200ZM12 5.800a6.200 6.200 0 1 0 0 12.400 6.200 6.200 0 0 0 0-12.400ZM12 2.800v3M12 18.200v3M2.800 12h3M18.200 12h3M5.500 5.500l2.100 2.100M16.400 16.400l2.100 2.100M18.500 5.500l-2.100 2.100M7.600 16.400l-2.100 2.100',
  plus: 'M12 5.500v13M5.500 12h13',
  play: 'M8 5.500v13l10.500-6.500Z',
  clock: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16ZM12 8v4.500l3 1.500',
  calendar: 'M5 6h14v14H5ZM5 10h14M9 3.500V7M15 3.500V7',
  scale: 'M6 4h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM8 8.500a5.500 5.500 0 0 1 8 0l-2 2.500h-4Z',
  target: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16ZM12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM12 11.900v.200',
  glass: 'M6 4h12l-1.500 16h-9ZM6.700 11c2-1.500 3.500-1.500 5.300-.300s3.300 1.200 5.300-.200',
  bulb: 'M9 17a6 6 0 1 1 6 0v1.500H9ZM10 21h4',
  rest: 'M18.500 14.500A7.500 7.500 0 0 1 9.500 5.500a7.500 7.500 0 1 0 9 9Z',
  arm: 'M12.409 13.017A5 5 0 0 1 22 15c0 3.866-4 7-9 7-4.077 0-8.153-.82-10.371-2.462-.426-.316-.631-.832-.62-1.362C2.118 12.723 2.627 2 10 2a3 3 0 0 1 3 3 2 2 0 0 1-2 2c-1.105 0-1.640-.444-2-1M15 14a5 5 0 0 0-7.584 2M9.964 6.825C8.019 7.977 9.500 13 8 15',
  flame: 'M8.500 14.500A2.500 2.500 0 0 0 11 12c0-1.380-.500-2-1-3-1.072-2.143-.224-4.054 2-6 .500 2.500 2 4.900 4 6.500 2 1.600 3 3.500 3 5.500a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.500 2.500 0 0 0 2.500 2.500Z',
  write: 'M5 20h14M6 16l1-4 9-9 3 3-9 9-4 1Z',
  camera: 'M3.5 8h4L9 5.500h6L16.5 8h4v11h-17ZM12 10a3.3 3.3 0 1 0 0 6.6 3.3 3.3 0 0 0 0-6.600Z',
  eye: 'M2.5 12S6 6 12 6s9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6ZM12 9.500a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5Z',
  chevron: 'M15 5l-7 7 7 7',
  close: 'M6 6l12 12M18 6L6 18',
  trash: 'M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13M10 11v5M14 11v5',
  swap: 'M4 8h14l-3.500-3.500M20 16H6l3.500 3.500',
  cart: 'M3 4h2.500l2 11h10l2-8H6.200M9 19.200a.8.8 0 1 0 0 1.600.8.8 0 0 0 0-1.600ZM16.500 19.200a.8.8 0 1 0 0 1.600.8.8 0 0 0 0-1.600Z',
  fridge: 'M6 3h12v18H6ZM6 10h12M9 6v1.500M9 13v3',
  sweet: 'M8.500 12a3.500 3.500 0 1 0 7 0 3.500 3.500 0 1 0-7 0ZM8.700 10.500 4 8v8l4.700-2.500M15.300 10.500 20 8v8l-4.700-2.500',
  chat: 'M4 5h16v11H11l-4.500 4v-4H4Z',
  send: 'M20 12H5M11 6l-6 6 6 6',
  mic: 'M12 3a2.800 2.800 0 0 0-2.800 2.800v5.400a2.800 2.800 0 0 0 5.600 0V5.800A2.800 2.800 0 0 0 12 3ZM6 11a6 6 0 0 0 12 0M12 17v4M9 21h6',
  trophy: 'M7 4h10v5a5 5 0 0 1-10 0ZM7 5.500H4c0 3 1 4.500 3.300 4.700M17 5.500h3c0 3-1 4.500-3.300 4.700M12 14v4M8.500 20.500h7M10 18h4',
  walk: 'M13 3.200a1.6 1.6 0 1 0 0 3.2 1.6 1.6 0 0 0 0-3.200ZM12.5 8.5 9 11v3M12.5 8.500l-1 6 3.5 2.5 1 4M11.5 14.5 10 18l-3 3M13 10l2 2.500h3',
};

export function icon(name) {
  return svg('svg', { viewBox: '0 0 24 24', class: `icon icon-${name}`, 'aria-hidden': 'true' }, svg('path', { d: ICONS[name] }));
}

export const iconButton = (name, label, onClick, props = {}) =>
  h('button', { type: 'button', class: 'icon-btn', 'aria-label': label, title: label, onClick, ...props }, icon(name));

const backButton = (onClick) => h('button', { type: 'button', class: 'back', 'aria-label': 'הקודם', onClick }, icon('chevron'), h('span', {}, 'הקודם'));

// What "הקודם" does on the screen that is shown, or null on a screen that was opened from the bar
let screenBack = null;
export const setScreenBack = (goBack) => { screenBack = goBack; };

// The title on the beach. It stays in view while scrolling, and the picture is the way to the settings.
export const screenHead = (title, end) => h('header', { class: end ? 'screen-head with-end' : 'screen-head' },
  screenBack && backButton(() => screenBack?.()),
  h('h1', {}, title), h('div', { class: 'head-end' }, end,
    h('a', { class: 'portrait', href: '#settings', 'aria-label': 'הגדרות', title: 'הגדרות' }, h('img', { src: 'images/logo-woman.webp', alt: '' }))));

export const sectionTitle = (iconName, title, end) => h('div', { class: 'section-title' }, icon(iconName), h('h2', {}, title), end);

// A row of tabs under the title. id: null when none is chosen.
export const tabs = (label, list, chosen, onPick) => h('div', { class: 'tabs', role: 'group', 'aria-label': label }, list.map(({ id, name }) =>
  h('button', { type: 'button', 'aria-pressed': String(id === chosen), onClick: () => onPick(id) }, name)));

// How much of a target was reached. The numbers are written beside it, so it is not read aloud.
const part = (value, target) => Math.max(0, Math.min(100, Math.round((value / target) * 100) || 0));
export const ring = (value, target) => svg('svg', { viewBox: '0 0 120 120', class: value > target ? 'ring over' : 'ring', 'aria-hidden': 'true' },
  svg('circle', { cx: 60, cy: 60, r: 53 }),
  part(value, target) ? svg('circle', { class: 'filled', cx: 60, cy: 60, r: 53, pathLength: 100, 'stroke-dasharray': `${part(value, target)} 100`, transform: 'rotate(-90 60 60)' }) : []);
export const bar = (value, target) => svg('svg', { viewBox: '0 0 100 8', preserveAspectRatio: 'none', class: 'bar', 'aria-hidden': 'true' },
  svg('rect', { width: 100, height: 8 }), svg('rect', { class: 'filled', x: 100 - part(value, target), width: part(value, target), height: 8 }));

// Replaces the content and keeps the keyboard focus on the same control
export function redraw(screen, ...content) {
  const label = screen.contains(document.activeElement) ? document.activeElement.getAttribute('aria-label') : null;
  screen.replaceChildren(...content.flat().filter(Boolean));
  if (label) [...screen.querySelectorAll('[aria-label]')].find((el) => el.getAttribute('aria-label') === label)?.focus({ preventScroll: true });
}

let fieldId = 0;
// input: the field itself, when it is inside another element
export function field(label, content, note, input = content) {
  input.id ||= `field-${fieldId += 1}`;
  return h('div', { class: 'field' }, h('label', { for: input.id }, label), content, note && h('small', {}, note));
}

export const numberInput = (value, props = {}) =>
  h('input', { type: 'number', inputmode: 'decimal', step: 'any', min: '0', value: value === null || value === undefined ? '' : String(value), ...props });

// An empty field is null, and anything that is not a number is NaN
export function readNumber(input) {
  if (input.validity.badInput) return NaN;
  return input.value.trim() === '' ? null : Number(input.value);
}

export const checkbox = (label, checked, onChange, props = {}) =>
  h('input', { type: 'checkbox', class: 'check', 'aria-label': label, checked, onChange, ...props });

let toastTimer;
// action: { text, run }, a button in the message, such as undo
export function toast(message, isError = false, action = null) {
  const el = document.getElementById('toast');
  const button = action && h('button', { type: 'button', onClick: () => { el.hidePopover(); action.run(); } }, action.text);
  el.replaceChildren(...(button ? [h('span', {}, message), button] : [message]));
  el.className = `toast${isError ? ' error' : ''}${button ? ' with-action' : ''}`;
  // Showing it again puts it above an open panel
  if (el.matches(':popover-open')) el.hidePopover();
  el.showPopover();
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.hidePopover(), isError ? 7000 : action ? 5000 : 3000);
}

export const saveFailed = (what = 'השינוי') =>
  toast(navigator.onLine ? `עוד לא נשמר: ${what}. נסי שוב.` : `אין חיבור לאינטרנט. עוד לא נשמר: ${what}.`, true);

// The panel that the next one came from and that was closed for it, so "הקודם" can open it again
let cameFrom = null;
export async function openFrom(reopen, open) {
  cameFrom = reopen;
  try {
    await open();
  } finally {
    if (cameFrom === reopen) cameFrom = null;
  }
}

// A panel that slides up from the bottom. "הקודם" goes one step back: a panel with a few steps sets dialog.goBack.
export function openSheet(title, content, { onClose } = {}) {
  const heading = h('h2', { id: `sheet-title-${fieldId += 1}`, tabindex: '-1' }, title);
  const dialog = h('dialog', { class: 'sheet', 'aria-labelledby': heading.id });
  dialog.reopen = cameFrom;
  cameFrom = null;
  const back = () => {
    if (dialog.goBack) { dialog.goBack(); return; }
    dialog.close();
    dialog.reopen?.();
  };
  dialog.append(h('div', { class: 'sheet-head' }, backButton(back), heading, iconButton('close', 'סגירה', () => dialog.close())), content);
  dialog.addEventListener('close', () => { dialog.remove(); onClose?.(); });
  document.body.append(dialog);
  dialog.showModal();
  // Otherwise the first button gets the focus, and looks as if it was chosen
  heading.focus({ preventScroll: true });
  return dialog;
}

// How long after a choice the panel that it opens can still go back to the list. Some read the days first.
const OPENS_WITHIN = 2000;

// A panel of choices: every button in it closes it, and "הקודם" in what it opened returns to it
export function openChoices(title, content) {
  const dialog = openSheet(title, content);
  const reopen = () => openChoices(title, content);
  content.addEventListener('click', (event) => {
    if (!event.target.closest('button')) return;
    dialog.close();
    openFrom(reopen, () => new Promise((resolve) => { setTimeout(resolve, OPENS_WITHIN); }));
  }, { capture: true, signal: closing(dialog) });
  return dialog;
}

function closing(dialog) {
  const controller = new AbortController();
  dialog.addEventListener('close', () => controller.abort());
  return controller.signal;
}

// A panel that is drawn again after every change on the screen under it. view returns its content,
// or null when there is nothing left to show.
export function openLive(title, view, options) {
  const body = h('div', { class: 'stack' });
  const dialog = openSheet(title, body, options);
  const refresh = () => {
    if (!dialog.isConnected) return;
    const content = view(() => dialog.close());
    if (content) redraw(body, ...[content].flat());
    else dialog.close();
  };
  refresh();
  return refresh;
}

// One short row: a picture or an icon, a name with a line under it, and something at the end.
// With onClick or href the name opens more.
export function row({ lead, name, note, label, onClick, href, disabled }, ...end) {
  const text = [h('span', { class: 'row-name' }, name), note && h('small', {}, note)];
  const props = { class: 'row-main', 'aria-label': label };
  const main = href ? h('a', { ...props, href }, text) : onClick ? h('button', { ...props, type: 'button', disabled, onClick }, text) : h('div', { class: 'row-main' }, text);
  // The picture, a tag and the arrow open it too. Only what has its own action does not.
  const openToo = (event) => { if (!event.target.closest('a, button, input, label, .check-area')) main.click(); };
  const opens = Boolean(href || onClick) && !disabled;
  return h('div', { class: opens ? 'row opens' : 'row', onClick: opens && openToo }, lead && h('span', { class: 'row-lead' }, lead), main, ...end);
}

// Blocks a second press while the first is still saving
export async function busy(button, action) {
  if (button.disabled) return;
  button.disabled = true;
  try { await action(); } finally { button.disabled = false; }
}

// A form with a field that is missing is not sent, and a phone can show that hardly or not at all. This says it.
export function sayWhatIsMissing() {
  let isSaid = false;
  document.addEventListener('invalid', ({ target }) => {
    if (isSaid) return;
    isSaid = true;
    setTimeout(() => { isSaid = false; });
    const name = target.labels?.[0]?.firstChild?.textContent ?? target.getAttribute('aria-label') ?? '';
    toast(target.validity.valueMissing ? `צריך למלא: ${name}` : `כדאי לבדוק: ${name}`, true);
  }, true);
}

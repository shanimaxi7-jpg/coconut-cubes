// Small helpers for building the page. Text always goes in as text, never as HTML.
import { weekday } from './calc.js';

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
  home: 'M3 11.5 12 4l9 7.5M5.5 10v10h13V10M10 20v-6h4v6',
  menu: 'M7 3v7a2.5 2.5 0 0 0 2.5 2.5V21M4.5 3v5A4 4 0 0 0 9.5 12M12 3v5a4 4 0 0 1-2.5 4M17 21V3c-2 1.5-3 4-3 7 0 2 1 3 3 3',
  dumbbell: 'M3 9.500v5M6 7v10M18 7v10M21 9.500v5M6 12h12',
  chart: 'M4 20h16M6.5 20v-6h3v6M11 20V9h3v11M15.5 20V4h3v16',
  settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.800a2.2 2.2 0 1 0 0 4.4 2.2 2.2 0 0 0 0-4.400ZM9 14.800a2.2 2.2 0 1 0 0 4.4 2.2 2.2 0 0 0 0-4.400Z',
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
  return svg('svg', { viewBox: '0 0 24 24', class: 'icon', 'aria-hidden': 'true' }, svg('path', { d: ICONS[name] }));
}

export const iconButton = (name, label, onClick, props = {}) =>
  h('button', { type: 'button', class: 'icon-btn', 'aria-label': label, title: label, onClick, ...props }, icon(name));

// Replaces the content and keeps the keyboard focus on the same control
export function redraw(screen, ...content) {
  const label = screen.contains(document.activeElement) ? document.activeElement.getAttribute('aria-label') : null;
  screen.replaceChildren(...content.flat().filter(Boolean));
  if (label) [...screen.querySelectorAll('[aria-label]')].find((el) => el.getAttribute('aria-label') === label)?.focus({ preventScroll: true });
}

let fieldId = 0;
export function field(label, input, note) {
  input.id ||= `field-${fieldId += 1}`;
  return h('div', { class: 'field' }, h('label', { for: input.id }, label), input, note && h('small', {}, note));
}

export const numberInput = (value, props = {}) =>
  h('input', { type: 'number', inputmode: 'decimal', step: 'any', min: '0', value: value === null || value === undefined ? '' : String(value), ...props });

// An empty field is null, and anything that is not a number is NaN
export function readNumber(input) {
  if (input.validity.badInput) return NaN;
  return input.value.trim() === '' ? null : Number(input.value);
}

export function progressBar(percent, over, label) {
  const fill = h('span', { class: over ? 'fill over' : 'fill' });
  fill.style.width = `${percent}%`;
  return h('div', { class: 'bar', role: 'progressbar', 'aria-label': label, 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(percent) }, fill);
}

export const checkbox = (label, checked, onChange, props = {}) =>
  h('input', { type: 'checkbox', class: 'check', 'aria-label': label, checked, onChange, ...props });

let toastTimer;
export function toast(message, isError = false) {
  const el = document.getElementById('toast');
  el.textContent = message;
  el.className = isError ? 'toast error' : 'toast';
  // Showing it again puts it above an open panel
  if (el.matches(':popover-open')) el.hidePopover();
  el.showPopover();
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.hidePopover(), isError ? 7000 : 3000);
}

export const saveFailed = (what = 'השינוי') =>
  toast(navigator.onLine ? `${what} לא נשמר. נסי שוב.` : `אין חיבור לאינטרנט. ${what} לא נשמר.`, true);

// A panel that slides up from the bottom
export function openSheet(title, content, { onClose } = {}) {
  const heading = h('h2', { id: `sheet-title-${fieldId += 1}` }, title);
  const dialog = h('dialog', { class: 'sheet', 'aria-labelledby': heading.id });
  dialog.append(h('div', { class: 'sheet-head' }, heading, iconButton('close', 'סגירה', () => dialog.close())), content);
  dialog.addEventListener('close', () => { dialog.remove(); onClose?.(); });
  document.body.append(dialog);
  dialog.showModal();
  return dialog;
}

// Blocks a second press while the first is still saving
export async function busy(button, action) {
  if (button.disabled) return;
  button.disabled = true;
  try { await action(); } finally { button.disabled = false; }
}

// The first week can be shorter, so the letter comes from the date and not from its place
export const weekPicker = (dates, selected, letters, names, onPick) =>
  h('div', { class: 'week', role: 'group', 'aria-label': 'בחירת יום' }, dates.map((date) =>
    h('button', { type: 'button', 'aria-pressed': String(date === selected), 'aria-label': `יום ${names[weekday(date)]}`, onClick: () => onPick(date) }, letters[weekday(date)])));

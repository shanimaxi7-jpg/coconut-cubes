// My kitchen: a picture of the fridge and the freezer with what is inside, and the groceries at home
import { DAY_NAMES, shortDate, today, weekday } from '../calc.js';
import { loadKitchen, loadShop, state, updateKitchen } from '../data.js';
import { atHome, groceryName, removeGrocery, setAtHome, setToBuy } from '../groceries.js';
import { KINDS, STATES, freshness, goodUntil, isFrozen, moveTo, shelf, suggestedKeep } from '../kitchen.js';
import { busy, field, h, icon, iconButton, numberInput, openSheet, readNumber, redraw, saveFailed, toast } from '../ui.js';
import { openShopping } from './shopping.js';

export async function renderKitchen() {
  const [shop] = await Promise.all([loadShop(), loadKitchen()]);
  const screen = h('div', { class: 'stack' });

  const change = async (mutate) => {
    try {
      await updateKitchen(mutate);
      return true;
    } catch (error) {
      console.error(error);
      saveFailed();
      return false;
    } finally {
      draw();
    }
  };
  const draw = () => redraw(screen,
    h('h1', { class: 'center' }, 'המטבח שלי'),
    h('button', { type: 'button', class: 'btn', onClick: () => openForm(null, change) }, '+ להכניס למקרר או למקפיא'),
    fridge(state.profile.kitchen.items, change),
    homeCard(shop, change),
    h('button', { type: 'button', class: 'card row-link', onClick: () => openShopping({ onClose: draw }) }, icon('cart'), h('h2', { class: 'h3' }, 'רשימת קניות'), icon('chevron')));

  draw();
  return screen;
}

// ---- Times in words ----

const isoDay = (date) => date.toLocaleDateString('en-CA');
const clock = (date) => date.toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' });

function dayText(date, now = new Date()) {
  const day = isoDay(date);
  for (const [away, name] of [[-1, 'אתמול'], [0, 'היום'], [1, 'מחר']]) {
    const other = new Date(now);
    other.setDate(other.getDate() + away);
    if (isoDay(other) === day) return name;
  }
  return `יום ${DAY_NAMES[weekday(day)]}, ${shortDate(day)}`;
}

const fullDate = (date) => `${shortDate(isoDay(date))}.${date.getFullYear()}`;

export function untilText(item, now = new Date()) {
  const until = goodUntil(item);
  const over = freshness(item, now) === 'over';
  if (isFrozen(item)) return over ? `עדיף היה עד ${fullDate(until)}` : `עדיף עד ${fullDate(until)}`;
  if (over) return `עבר הזמן: ${dayText(until, now)}, ${clock(until)}`;
  return `${item.state === 'thawed' ? 'לבשל' : 'טוב'} עד ${dayText(until, now)}, ${clock(until)}`;
}

function sinceText(item) {
  const since = new Date(item.since);
  const verb = { cooked: 'נכנס למקרר', thawed: 'הופשר', frozen: 'נכנס למקפיא' }[item.state];
  return isFrozen(item) ? `${verb} ${fullDate(since)}, ${clock(since)}` : `${verb} ${dayText(since)}, ${clock(since)}`;
}

// ---- The picture ----

function fridge(items, change) {
  const part = (title, states, empty) => {
    const inside = shelf(items, states);
    const rows = Array.from({ length: Math.ceil(inside.length / 2) }, (_, index) => inside.slice(index * 2, index * 2 + 2));
    return [
      h('h2', { class: 'h3' }, title),
      rows.length
        ? rows.map((row) => h('div', { class: 'shelf' }, row.map((item) => box(item, change))))
        : h('div', { class: 'shelf' }, h('p', { class: 'small' }, empty)),
    ];
  };
  return h('section', { class: 'fridge', 'aria-label': 'המקרר והמקפיא' },
    h('div', { class: 'freezer-part' }, part('מקפיא', ['frozen'], 'המקפיא ריק')),
    h('div', { class: 'fridge-part' }, part('מבושל', ['cooked'], 'אין אוכל מבושל'), part('הופשר', ['thawed'], 'אין משהו שהופשר')));
}

function box(item, change) {
  const { state: place } = item;
  return h('button', { type: 'button', class: `food-box ${freshness(item)}`, onClick: () => openItem(item, change) },
    h('span', { class: 'strong' }, item.name),
    place === 'frozen' && h('small', {}, `הוקפא ${fullDate(new Date(item.since))}`),
    h('small', {}, untilText(item)));
}

function openItem(item, change) {
  const act = (label, mutate, message, style) => {
    const button = h('button', { type: 'button', class: style, onClick: () => busy(button, async () => {
      if (await change(mutate)) { dialog.close(); toast(message); }
    }) }, label);
    return button;
  };
  const move = (place) => (kitchen) => {
    const found = kitchen.items.find(({ id }) => id === item.id);
    if (found) moveTo(found, place);
  };
  const dialog = openSheet(item.name, h('div', { class: 'stack' },
    h('p', {}, sinceText(item)),
    h('p', { class: 'strong' }, untilText(item)),
    isFrozen(item) && h('p', { class: 'small' }, 'במקפיא הזמן הוא לשמירה על הטעם, ולא עניין של בטיחות.'),
    isFrozen(item) && act('הפשרתי', move('thawed'), 'עבר למקרר, והזמן מתחיל עכשיו ✓', 'btn'),
    act('נגמר', (kitchen) => { kitchen.items = kitchen.items.filter(({ id }) => id !== item.id); }, 'הוצאתי מהרשימה ✓', isFrozen(item) ? 'btn second' : 'btn'),
    item.state === 'cooked' && freshness(item) !== 'over' && act('העברתי למקפיא', move('frozen'), 'עבר למקפיא ✓', 'btn second'),
    h('button', { type: 'button', class: 'btn text', onClick: () => { dialog.close(); openForm(item, change); } }, 'עריכה')));
}

// ---- Adding and editing ----

// The value of a date and time field is in the time of the device
const forInput = (date) => `${isoDay(date)}T${date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;

function openForm(item, change) {
  const draft = item ? { ...item } : { state: 'cooked', kind: 'cooked', since: new Date().toISOString(), keep: suggestedKeep('cooked', 'cooked') };
  const name = h('input', { type: 'text', required: true, maxlength: '60', value: item?.name ?? '', placeholder: 'למשל: מרק עדשים' });
  const since = h('input', { type: 'datetime-local', required: true, value: forInput(new Date(draft.since)) });
  const keep = numberInput(draft.keep, { min: '1', max: '36', step: '1', required: true, inputmode: 'numeric' });
  const choices = h('div', { class: 'stack' });
  const keepArea = h('div');
  const button = h('button', { type: 'submit', class: 'btn' }, 'שמירה');

  const pills = (label, list, key) => h('div', { class: 'pills', role: 'group', 'aria-label': label }, list.map((option) => {
    const pressed = draft[key] === option.id;
    return h('button', { type: 'button', class: 'pill', 'aria-label': option.name, 'aria-pressed': String(pressed), onClick: () => {
      draft[key] = option.id;
      if (draft.state === 'cooked') draft.kind = 'cooked';
      keep.value = String(suggestedKeep(draft.state, draft.kind));
      draw();
    } }, pressed ? `✓ ${option.name}` : option.name);
  }));
  const draw = () => {
    redraw(choices, pills('מה עשית', STATES, 'state'), draft.state !== 'cooked' && pills('מה זה', KINDS, 'kind'));
    redraw(keepArea, field(isFrozen(draft) ? 'כמה חודשים זה טוב' : 'כמה ימים זה טוב', keep, 'זו הצעה, ואפשר לשנות.'));
  };
  draw();

  const save = (event) => {
    event.preventDefault();
    if (!name.value.trim()) { name.value = ''; name.reportValidity(); return; }
    busy(button, async () => {
      const saved = { id: item?.id ?? crypto.randomUUID(), name: name.value.trim(), state: draft.state, kind: draft.kind, since: new Date(since.value).toISOString(), keep: readNumber(keep) };
      const done = await change((kitchen) => { kitchen.items = [...kitchen.items.filter(({ id }) => id !== saved.id), saved]; });
      if (done) { dialog.close(); toast(untilText(saved)); }
    });
  };
  const dialog = openSheet(item ? 'עריכה' : 'מה נכנס?', h('form', { class: 'stack', onSubmit: save },
    choices, field('מה זה', name), field('מתי', since), keepArea, button));
}

// ---- Groceries at home ----

function homeCard(shop, change) {
  const names = atHome(state.profile.kitchen, today()).map((row) => row.name).sort((a, b) => a.localeCompare(b, 'he'));
  const input = h('input', { type: 'text', required: true, maxlength: '60', placeholder: 'למשל: מלח' });
  const button = h('button', { type: 'submit', class: 'btn' }, 'הוספה');
  const add = (event) => {
    event.preventDefault();
    const name = groceryName(shop, input.value);
    if (name) busy(button, () => change((kitchen) => setAtHome(kitchen, shop, name, today())));
  };
  return h('section', { class: 'card stack' },
    h('h2', {}, 'יש לי בבית'),
    h('p', { class: 'small' }, 'מה שכאן לא מופיע ברשימת הקניות. "נגמר" מעביר לשם. ירקות, בשר וכל מה שקנית לפי כמות נשארים כאן לשבוע.'),
    h('form', { class: 'add-line', onSubmit: add }, field('להוסיף מוצר', input), button),
    names.length > 0 && h('ul', { class: 'rows' }, names.map((name) => {
      const out = h('button', { type: 'button', class: 'pill', 'aria-label': `נגמר: ${name}`, onClick: () => busy(out, async () => {
        if (await change((kitchen) => setToBuy(kitchen, name))) toast(`${name}: ברשימת הקניות ✓`);
      }) }, 'נגמר');
      return h('li', {}, h('span', { class: 'grow' }, name), out,
        iconButton('trash', `למחוק בלי לקנות: ${name}`, () => change((kitchen) => removeGrocery(kitchen, name))));
    })));
}

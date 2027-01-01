// The shopping list: what the menu of the coming seven days needs, and what was added by hand
import { DAY_NAMES, SLOTS, addDays, shortDate, today, weekday } from '../calc.js';
import { comingMenus, readyKitchen, state, stockNow, updateKitchen } from '../data.js';
import { PLACES, buyAgain, byGroup, dontBuy, groceryBefore, groceryName, mealsWith, needs, placeOf, restoreGrocery, setToBuy, shoppingList } from '../groceries.js';
import { leftText, purchase, putAtHome } from '../stock.js';
import { busy, checkbox, h, icon, iconButton, openLive, redraw, row as line, saveFailed, screenHead, toast } from '../ui.js';
import { foodTabs } from './food-tabs.js';
import { openPurchase } from './purchase.js';
import { spendingRow } from './spending.js';
import { openHomeList, openStock } from './kitchen.js';
import { swapButton } from './menu.js';

// A ticked line leaves a moment after the last tick, so the list never jumps under the finger
const LEAVES_AFTER = 900;

// Makes the children of a parent the wanted ones, without touching those that are already in place
function sync(parent, wanted) {
  for (const child of [...parent.children]) if (!wanted.includes(child)) child.remove();
  wanted.forEach((child, index) => { if (parent.children[index] !== child) parent.insertBefore(child, parent.children[index] ?? null); });
}

export async function renderShopping() {
  const body = h('div', { class: 'stack' });
  let [shop, { menus, ready }] = await Promise.all([readyKitchen(), comingMenus()]);
  const atHome = (name) => stockNow(ready).find((row) => row.name === name);
  // What was ticked in this visit: gone from the list, and kept at the bottom for a tick by mistake
  const bought = new Map();
  const gone = new Set();
  let leaving;
  const taken = new Map();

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
  const buy = async (line) => {
    const before = groceryBefore(state.profile.kitchen, line.name);
    const { grams } = purchase(shop, line);
    const left = atHome(line.name)?.left ?? 0;
    const item = { line, before };
    bought.set(line.name, item);
    clearTimeout(leaving);
    leaving = setTimeout(() => { for (const name of bought.keys()) gone.add(name); draw(); }, LEAVES_AFTER);
    if (!await change((kitchen) => putAtHome(kitchen, line.name, grams, 'list', left))) { bought.delete(line.name); gone.delete(line.name); draw(); return; }
    toast(`${line.name}: עכשיו ${PLACES.find(({ id }) => id === placeOf(shop, state.profile.kitchen, line.name)).in} ✓`, false, { text: 'ביטול', run: () => { if (bought.get(line.name) === item) undo(item); } });
  };
  const undo = async ({ line, before }) => {
    const wasGone = gone.delete(line.name);
    bought.delete(line.name);
    if (!await change((kitchen) => restoreGrocery(kitchen, before))) { bought.set(line.name, { line, before }); if (wasGone) gone.add(line.name); draw(); }
  };

  // Not buying it: the line stays in its place in this visit, and later it is in the list at the bottom
  const takeOff = async (item) => {
    const before = groceryBefore(state.profile.kitchen, item.name);
    taken.set(item.name, { line: item, before });
    if (!await change((kitchen) => dontBuy(kitchen, item.name))) { taken.delete(item.name); draw(); }
  };
  const bringBack = async (name) => {
    const { before } = taken.get(name) ?? {};
    if (await change((kitchen) => (before ? restoreGrocery(kitchen, before) : buyAgain(kitchen, name)))) { taken.delete(name); draw(); }
  };

  // The meals that need something that is not going to be bought, each with a way to choose another one
  const openMeals = (name) => {
    let refresh = () => {};
    const reload = async () => { ({ menus, ready } = await comingMenus()); draw(); refresh(); };
    refresh = openLive(`בלי ${name}`, () => {
      const rows = mealsWith(menus, state.meals, shop, name);
      if (!rows.length) return [h('p', {}, `אין עכשיו ארוחה בתפריט שצריכה ${name}.`)];
      return [h('p', { class: 'small' }, `הארוחות האלה צריכות ${name}. אפשר להחליף אותן בארוחה אחרת, או להשאיר.`),
        h('div', { class: 'lines' }, rows.map(({ index, slot: id, meal }) => {
          const date = addDays(today(), index);
          const slot = SLOTS.find((other) => other.id === id);
          return line({ name: meal.name, note: `יום ${DAY_NAMES[weekday(date)]}, ${shortDate(date)} · ${slot.name}` },
            swapButton(date, slot, meal, [], reload, null, (other) => !needs(other, shop, name)));
        }))];
    });
  };
  const offButtons = (name) => [
    mealsWith(menus, state.meals, shop, name).length > 0 && h('button', { type: 'button', class: 'pill', 'aria-label': `להחליף ארוחות שצריכות ${name}`, onClick: () => openMeals(name) }, 'להחליף ארוחה'),
    h('button', { type: 'button', class: 'pill', 'aria-label': `להחזיר לרשימה: ${name}`, onClick: () => bringBack(name) }, 'להחזיר'),
  ];

  const input = h('input', { type: 'text', required: true, maxlength: '60', 'aria-label': 'להוסיף לרשימה', placeholder: 'לבדוק אם יש, או להוסיף' });
  const addButton = h('button', { type: 'submit', class: 'btn' }, 'הוספה');
  const form = h('form', { class: 'add-line', onSubmit: (event) => {
    event.preventDefault();
    const name = groceryName(shop, input.value);
    if (name) busy(addButton, async () => { if (await change((kitchen) => setToBuy(kitchen, name))) { input.value = ''; look(); } });
  } }, input, addButton);

  // Typing a product shows at once if it is at home, so it is not bought twice
  const found = h('p', { class: 'small', role: 'status', hidden: true });
  const look = () => {
    const wanted = input.value.trim();
    const rows = wanted.length > 1 ? stockNow(ready).filter(({ name }) => name.includes(wanted) || name === groceryName(shop, wanted)) : [];
    found.hidden = wanted.length < 2;
    found.textContent = rows.length ? `יש בבית: ${rows.map((other) => `${other.name}${other.left === null ? '' : `, ${leftText(shop, other)}`}`).join(' · ')}` : `לא רשום שיש ${wanted} בבית.`;
  };
  input.addEventListener('input', look);

  const row = (line) => {
    if (taken.has(line.name)) return h('li', { class: 'taken' }, h('span', { class: 'grow' }, h('s', {}, line.name)), offButtons(line.name));
    const done = bought.get(line.name);
    const { text: amount } = purchase(shop, line);
    const text = amount ? `${line.name}: ${amount}` : line.name;
    const box = checkbox(`קניתי: ${text}`, Boolean(done), () => {
      box.disabled = true;
      drawn.delete(line.name);
      const item = bought.get(line.name);
      if (item) undo(item);
      else buy(line);
    });
    return h('li', { class: done ? 'bought' : '' }, h('label', { class: 'shop' }, box, h('span', {}, text)),
      done && iconButton('write', `כמות אחרת: ${line.name}`, () => openStock(shop, change, line.name)),
      !done && iconButton('close', `לא לקנות: ${line.name}`, () => takeOff(line)));
  };
  // A tick touches only its own line: every other line on the screen stays the same element
  const drawn = new Map();
  const rowOf = (line) => {
    const key = [purchase(shop, line).text, line.missing, bought.has(line.name), taken.has(line.name)].join('|');
    if (drawn.get(line.name)?.key !== key) drawn.set(line.name, { key, view: row(line) });
    return drawn.get(line.name).view;
  };
  const groups = new Map();
  const card = h('section', { class: 'card shop-groups' });
  const drawLines = (lines) => {
    const wanted = byGroup(lines, shop);
    sync(card, wanted.map((group) => {
      if (!groups.has(group.name)) {
        const view = h('ul', { class: 'shop-list' });
        groups.set(group.name, { view, box: h('div', {}, h('h3', {}, group.name), view) });
      }
      const { view, box } = groups.get(group.name);
      sync(view, group.lines.map(rowOf));
      return box;
    }));
  };
  const nothing = h('p', {});
  const rest = h('div', { class: 'stack' });
  const list = h('div', { class: 'stack' }, card, nothing, rest);
  const draw = () => {
    const { lines, leftOut, off } = shoppingList(menus, state.meals, shop, state.profile.kitchen, stockNow(ready));
    // A line that was ticked by mistake is where it was
    for (const name of taken.keys()) if (!off.includes(name)) taken.delete(name);
    const kept = new Map([...bought, ...taken]);
    const shown = [...lines.filter(({ name }) => !kept.has(name)), ...[...kept.values()].map((item) => item.line).filter(({ name }) => !gone.has(name))];
    const inCart = [...gone].map((name) => bought.get(name)?.line).filter(Boolean);
    const home = leftOut.filter((name) => !bought.has(name));
    const isOpen = list.querySelector('.off-list')?.open ?? false;
    const isCartOpen = list.querySelector('.cart')?.open ?? false;
    const others = off.filter((name) => !taken.has(name));
    drawLines(shown);
    card.hidden = !shown.length;
    nothing.hidden = shown.length > 0;
    nothing.textContent = inCart.length ? 'קנית הכול ✓' : 'אין כרגע מה לקנות.';
    redraw(rest,
      inCart.length > 0 && h('details', { class: 'card cart', open: isCartOpen }, h('summary', {}, `סימנתי עכשיו (${inCart.length})`), h('ul', { class: 'shop-list' }, inCart.map(row))),
      others.length > 0 && h('details', { class: 'card off-list', open: isOpen }, h('summary', {}, `החלטתי לא לקנות (${others.length})`),
        h('ul', { class: 'shop-list' }, others.map((name) => h('li', { class: 'taken' }, h('span', { class: 'grow' }, name), offButtons(name))))),
      h('details', { class: 'card' }, h('summary', {}, 'איך הרשימה נבנית'),
        h('p', { class: 'small' }, 'מה שהתפריט צריך לשבעת הימים הקרובים, פחות מה שנשאר בבית, ומה שהוספת. כל יום נכנס לרשימה יום חדש. מה שסומן יורד מהרשימה ועובר למקרר או למזווה, ומה שבישלת או אכלת יורד ממנו. ✕ מוריד מוצר מהרשימה בלי לקנות, והוא לא חוזר עד שמחזירים אותו.'),
        home.length > 0 && h('p', { class: 'small' }, `לא ברשימה, כי יש בבית: ${home.sort((a, b) => a.localeCompare(b, 'he')).join(', ')}`)));
  };
  const homeButton = h('button', { type: 'button', class: 'btn second', onClick: () => openHomeList(shop, change) }, 'מה יש בבית?');
  const photoButton = h('button', { type: 'button', class: 'btn second', onClick: () => openPurchase({
    shop, listNames: () => shoppingList(menus, state.meals, shop, state.profile.kitchen, stockNow(ready)).lines.map(({ name }) => name),
    leftOf: (name) => { const row = atHome(name); return row ? row.left : 0; }, change, onSaved: () => { bought.clear(); gone.clear(); draw(); spending.reload(); },
  }) }, icon('camera'), 'צילום קנייה');
  const spending = spendingRow();
  redraw(body, form, found, h('div', { class: 'two' }, homeButton, photoButton), list, spending.view);
  draw();
  return h('div', { class: 'screen compact' }, screenHead('רשימת קניות'), foodTabs('shopping'), body);
}

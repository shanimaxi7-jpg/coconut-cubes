// The shopping list: what the menu of the coming seven days needs, and what was added by hand
import { comingMenus, readyKitchen, state, stockNow, updateKitchen } from '../data.js';
import { byGroup, groceryBefore, groceryName, removeGrocery, restoreGrocery, setToBuy, shoppingList } from '../groceries.js';
import { leftText, purchase, putAtHome } from '../stock.js';
import { busy, checkbox, h, iconButton, redraw, saveFailed, screenHead } from '../ui.js';
import { foodTabs } from './food-tabs.js';
import { openHomeList, openStock } from './kitchen.js';

export async function renderShopping() {
  const body = h('div', { class: 'stack' });
  const [shop, { menus, ready }] = await Promise.all([readyKitchen(), comingMenus()]);
  const atHome = (name) => stockNow(ready).find((row) => row.name === name);
  // What was ticked in this visit stays in its place, so the next line does not jump under the finger
  const bought = new Map();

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
    bought.set(line.name, { line, before });
    if (!await change((kitchen) => putAtHome(kitchen, line.name, grams, 'list', left))) { bought.delete(line.name); draw(); }
  };
  const undo = async ({ line, before }) => {
    bought.delete(line.name);
    if (!await change((kitchen) => restoreGrocery(kitchen, before))) { bought.set(line.name, { line, before }); draw(); }
  };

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
    const done = bought.get(line.name);
    const { text: amount } = purchase(shop, line);
    const text = amount ? `${line.name}: ${amount}` : line.name;
    const box = checkbox(`קניתי: ${text}`, Boolean(done), () => { box.disabled = true; if (done) undo(done); else buy(line); });
    return h('li', { class: done ? 'bought' : '' }, h('label', { class: 'shop' }, box, h('span', {}, text)),
      done && iconButton('write', `כמות אחרת: ${line.name}`, () => openStock(shop, change, line.name)),
      !done && line.byHand && iconButton('trash', `מחיקה: ${line.name}`, () => change((kitchen) => removeGrocery(kitchen, line.name))));
  };
  const list = h('div', { class: 'stack' });
  const draw = () => {
    const { lines, leftOut } = shoppingList(menus, state.meals, shop, state.profile.kitchen, stockNow(ready));
    // A line that was ticked by mistake is where it was
    const shown = [...lines.filter(({ name }) => !bought.has(name)), ...[...bought.values()].map(({ line }) => line)];
    const home = leftOut.filter((name) => !bought.has(name));
    redraw(list,
      shown.length
        ? h('section', { class: 'card shop-groups' }, byGroup(shown, shop).map((group) => h('div', {}, h('h3', {}, group.name), h('ul', { class: 'shop-list' }, group.lines.map(row)))))
        : h('p', {}, 'אין כרגע מה לקנות.'),
      h('details', { class: 'card' }, h('summary', {}, 'איך הרשימה נבנית'),
        h('p', { class: 'small' }, 'מה שהתפריט צריך לשבעת הימים הקרובים, פחות מה שנשאר בבית, ומה שהוספת. כל יום נכנס לרשימה יום חדש. מה שסומן נכנס למלאי, ומה שבישלת או אכלת יורד ממנו.'),
        home.length > 0 && h('p', { class: 'small' }, `לא ברשימה, כי יש בבית: ${home.sort((a, b) => a.localeCompare(b, 'he')).join(', ')}`)));
  };
  const homeButton = h('button', { type: 'button', class: 'btn second', onClick: () => openHomeList(shop, change) }, 'מה כבר יש בבית?');
  redraw(body, form, found, homeButton, list);
  draw();
  return h('div', { class: 'screen compact' }, screenHead('רשימת קניות'), foodTabs('shopping'), body);
}

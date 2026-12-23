// The shopping list: what the menu of the coming seven days needs, and what was added by hand
import { today } from '../calc.js';
import { comingMenus, loadKitchen, loadShop, state, updateKitchen } from '../data.js';
import { byGroup, groceryBefore, groceryName, removeGrocery, restoreGrocery, setAtHome, setToBuy, shoppingList } from '../groceries.js';
import { busy, checkbox, field, h, iconButton, openSheet, redraw, saveFailed } from '../ui.js';

// For the note on the kitchen screen
export async function shoppingNames() {
  const [shop, menus] = await Promise.all([loadShop(), comingMenus(), loadKitchen()]);
  return shoppingList(menus, state.meals, shop, state.profile.kitchen, today()).lines.map(({ name }) => name);
}

export async function openShopping({ onClose } = {}) {
  const now = today();
  const body = h('div', { class: 'stack' }, h('p', { role: 'status' }, 'טוען...'));
  openSheet('רשימת קניות', body, { onClose });
  try {
    const [shop, menus] = await Promise.all([loadShop(), comingMenus(), loadKitchen()]);
    let last = null;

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
      const product = shop.products.find(({ name }) => name === line.name);
      const amount = line.byHand || product?.asNeeded ? null : line.needed;
      if (await change((kitchen) => setAtHome(kitchen, shop, line.name, now, amount))) { last = before; draw(); }
    };
    const undo = async () => {
      const before = last;
      if (await change((kitchen) => restoreGrocery(kitchen, before))) { last = null; draw(); }
    };

    const input = h('input', { type: 'text', required: true, maxlength: '60', placeholder: 'למשל: מלח' });
    const addButton = h('button', { type: 'submit', class: 'btn' }, 'הוספה');
    const form = h('form', { class: 'add-line', onSubmit: (event) => {
      event.preventDefault();
      const name = groceryName(shop, input.value);
      if (name) busy(addButton, async () => { if (await change((kitchen) => setToBuy(kitchen, name))) input.value = ''; });
    } }, field('להוסיף לרשימה', input), addButton);

    const row = (line) => {
      const text = line.text ? `${line.name}: ${line.text}` : line.name;
      const box = checkbox(`קניתי: ${text}`, false, () => { box.disabled = true; buy(line); });
      return h('li', {}, h('label', { class: 'shop' }, box, h('span', {}, text)),
        line.byHand && iconButton('trash', `מחיקה: ${line.name}`, () => change((kitchen) => removeGrocery(kitchen, line.name))));
    };
    const list = h('div', { class: 'stack' });
    const draw = () => {
      const { lines, leftOut } = shoppingList(menus, state.meals, shop, state.profile.kitchen, now);
      redraw(list,
        h('p', { class: 'small' }, 'לתפריט של שבעת הימים הקרובים, כולל היום, ומה שהוספת. ארוחה שמבשלים ליומיים נספרת לשני הימים. מוצר בלי כמות: מספיקה אריזה אחת.'),
        lines.length
          ? byGroup(lines, shop).map((group) => h('section', {}, h('h3', {}, group.name), h('ul', { class: 'rows' }, group.lines.map(row))))
          : h('p', {}, 'אין כרגע מה לקנות.'),
        leftOut.length > 0 && h('details', {}, h('summary', {}, 'לא ברשימה, כי יש בבית'), h('p', { class: 'small' }, leftOut.sort((a, b) => a.localeCompare(b, 'he')).join(', '))),
        last && h('div', { class: 'undo', role: 'status' }, h('span', { class: 'grow' }, `${last.name}: עבר ל"יש לי בבית"`), h('button', { type: 'button', onClick: undo }, 'ביטול')));
    };
    redraw(body, form, list);
    draw();
  } catch (error) {
    console.error(error);
    body.replaceChildren(h('p', { class: 'error-text', role: 'alert' }, 'לא הצלחתי לטעון את הרשימה. בדקי את החיבור לאינטרנט ונסי שוב.'));
  }
}

// The shopping list for the coming seven days, calculated from the menu
import { isBought, shoppingList, today } from '../calc.js';
import { comingMenus, saveProfile, state } from '../data.js';
import { checkbox, h, openSheet, redraw, saveFailed } from '../ui.js';

let products = null;

export async function openShopping() {
  const now = today();
  const body = h('div', { class: 'stack' }, h('p', { role: 'status' }, 'טוען...'));
  openSheet('רשימת קניות', body);
  try {
    products ??= await fetch('data/shopping.json').then((response) => {
      if (!response.ok) throw new Error(`shopping.json: ${response.status}`);
      return response.json();
    });
    const lines = shoppingList(await comingMenus(), state.meals, products);
    // Only lines that are still needed are kept
    const save = async (rows) => {
      try {
        await saveProfile({ shopping_checked: rows.filter((row) => lines.some((line) => line.key === row.key)) });
      } catch (error) {
        console.error(error);
        saveFailed();
      }
      draw();
    };
    const toggle = (line, bought) => {
      const others = state.profile.shopping_checked.filter((row) => row.key !== line.key);
      save(bought ? others : [...others, { key: line.key, amount: line.amount, date: now }]);
    };
    const draw = () => {
      const checked = state.profile.shopping_checked;
      redraw(body,
        h('p', {}, 'לכל הארוחות בתפריט בשבעת הימים הקרובים, כולל היום. מוצר בלי כמות: מספיקה אריזה אחת.'),
        lines.length
          ? h('ul', { class: 'rows' }, lines.map((line) => {
            const bought = isBought(line, checked, now);
            const text = line.text ? `${line.key}: ${line.text}` : line.key;
            return h('li', {}, h('label', { class: bought ? 'shop bought' : 'shop' }, checkbox(text, bought, () => toggle(line, bought)), h('span', {}, text)));
          }))
          : h('p', {}, 'אין ארוחות בתפריט, ולכן הרשימה ריקה.'),
        checked.length > 0 && h('button', { type: 'button', class: 'btn text', onClick: () => save([]) }, 'ניקוי כל הסימונים'));
    };
    draw();
  } catch (error) {
    console.error(error);
    body.replaceChildren(h('p', { class: 'error-text', role: 'alert' }, 'לא הצלחתי לטעון את הרשימה. בדקי את החיבור לאינטרנט ונסי שוב.'));
  }
}

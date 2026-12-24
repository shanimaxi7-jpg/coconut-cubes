// What the shopping cost, and where it was cheaper. It comes only from receipts that were saved.
import { addDays, today } from '../calc.js';
import { deleteReceipt, loadReceipts } from '../data.js';
import { biggest, cheaperBefore, compareStores, monthOf, spent, unitPrice } from '../receipts.js';
import { busy, h, icon, openLive, openSheet, redraw, row, saveFailed } from '../ui.js';
import { receiptDate, shekels } from './purchase.js';

const MONTHS = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];
const monthName = (month) => `${MONTHS[Number(month.slice(5)) - 1]} ${month.slice(0, 4)}`;

// One row under the shopping list. It stays hidden until there is a receipt, and when it cannot be loaded.
export function spendingRow() {
  const view = h('div', { hidden: true });
  let receipts = [];
  const draw = () => {
    view.hidden = !receipts.length;
    const month = receipts.filter((receipt) => monthOf(receipt) === today().slice(0, 7));
    redraw(view, h('section', { class: 'card lines' }, row({ lead: icon('chart'), name: 'כמה הוצאתי', note: `החודש: ${shekels(spent(month))}`, onClick: open }, icon('chevron'))));
  };
  const reload = async () => {
    try { receipts = await loadReceipts(); } catch (error) { console.error(error); }
    draw();
  };
  const open = () => openSpending(() => receipts, reload);
  reload();
  return { view, reload };
}

function openSpending(all, reload) {
  let month = monthOf(all()[0]);
  let refresh = () => {};
  refresh = openLive('כמה הוצאתי', () => {
    const receipts = all();
    if (!receipts.length) return null;
    const months = [...new Set(receipts.map(monthOf))].sort().reverse();
    if (!months.includes(month)) [month] = months;
    const shown = receipts.filter((receipt) => monthOf(receipt) === month);
    const before = addDays(`${month}-01`, -1).slice(0, 7);
    const last = receipts.filter((receipt) => monthOf(receipt) === before);
    const pick = (next) => { month = next; refresh(); };
    return [
      months.length > 1 && h('div', { class: 'pills', role: 'group', 'aria-label': 'חודש' }, months.slice(0, 6).map((option) =>
        h('button', { type: 'button', class: 'pill', 'aria-pressed': String(option === month), onClick: () => pick(option) }, monthName(option)))),
      h('div', { class: 'spent' }, h('strong', {}, shekels(spent(shown))), h('span', {}, `${monthName(month)}, ${shown.length === 1 ? 'קנייה אחת' : `${shown.length} קניות`}`),
        last.length > 0 && h('small', {}, `ב${monthName(before)}: ${shekels(spent(last))}`)),
      savings(receipts),
      h('section', {}, h('h3', {}, 'על מה הלך הכי הרבה'), h('ul', { class: 'rows' }, biggest(shown).map(({ name, paid }) => h('li', {}, h('span', {}, name), h('strong', {}, shekels(paid)))))),
      h('section', {}, h('h3', {}, 'הקניות'), h('div', { class: 'lines' }, shown.map((receipt) =>
        row({ name: receipt.store ?? 'קנייה', note: `${receiptDate(receipt)} · ${receipt.items.length} מוצרים`, onClick: () => openReceipt(receipt, async () => { await reload(); refresh(); }) },
          h('strong', {}, shekels(spent([receipt]))), icon('chevron'))))),
    ];
  });
}

function savings(receipts) {
  const cheaper = cheaperBefore(receipts).slice(0, 5);
  const stores = compareStores(receipts);
  const text = receipts.length < 2 ? 'אחרי הקבלה הבאה אפשר יהיה להשוות מחירים של אותו מוצר. השוואה בין חנויות תופיע אחרי 3 קבלות מכל חנות.'
    : 'אין כרגע מוצר שהיה זול יותר בקנייה אחרת.';
  return h('section', { class: 'coach' }, h('strong', {}, 'איפה אפשר לחסוך'),
    stores.map(({ cheap, other, percent, products }) => h('p', {}, `${cheap} זולה בכ-${percent}% מ${other}, לפי ${products} מוצרים שקנית בשתיהן.`)),
    cheaper.map(({ name, unit, last, best }) => h('p', {}, `${name}: ${shekels(last.value)} ${unit}. ב${best.store ?? 'קנייה קודמת'}, ${best.date.slice(8)}.${best.date.slice(5, 7)}, היה ${shekels(best.value)}.`)),
    !stores.length && !cheaper.length && h('p', {}, text));
}

function openReceipt(receipt, onDeleted) {
  const remove = h('button', { type: 'button', class: 'btn text' }, 'מחיקת הקבלה');
  let isSure = false;
  remove.addEventListener('click', () => {
    if (!isSure) { isSure = true; remove.textContent = 'למחוק? המלאי לא ישתנה'; return; }
    busy(remove, async () => {
      try {
        await deleteReceipt(receipt.id);
        dialog.close();
        await onDeleted();
      } catch (error) {
        console.error(error);
        saveFailed();
      }
    });
  });
  const dialog = openSheet(receipt.store ?? 'קנייה', h('div', { class: 'stack' },
    h('p', {}, `${receiptDate(receipt)} · ${shekels(spent([receipt]))}`),
    h('ul', { class: 'rows' }, receipt.items.map((item) => {
      const price = item.grams ? unitPrice(item) : null;
      return h('li', {}, h('span', {}, item.name, price && h('small', {}, ` ${shekels(price.value)} ${price.unit}`)), h('span', {}, item.paid ? shekels(item.paid) : ''));
    })), remove));
}

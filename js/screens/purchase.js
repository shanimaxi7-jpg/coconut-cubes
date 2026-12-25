// A purchase from photos: the groceries themselves, or a receipt. Everything is checked before it is saved.
import { askAi, shrinkPhoto } from '../ai.js';
import { shortDate, today, addDays } from '../calc.js';
import { loadReceipts, removeFile, saveReceipt, uploadPhoto } from '../data.js';
import { dontBuy, productNamed } from '../groceries.js';
import { bringHome, gramsBought, insteadOf, isSameReceipt, nameAtHome } from '../receipts.js';
import { gramsText } from '../stock.js';
import { busy, checkbox, field, h, icon, iconButton, numberInput, openSheet, readNumber, redraw, saveFailed, toast } from '../ui.js';

const MAX_PHOTOS = 4;
// Small print on a long receipt has to stay readable
const PHOTO_SIZE = 2400;
// An older receipt is saved for its prices only
const FRESH_DAYS = 7;

export const shekels = (value) => `${Number.isInteger(value) ? value : value.toFixed(2)} ₪`;

export function openPurchase({ shop, listNames, leftOf, change, onSaved }) {
  const body = h('div', { class: 'stack' });
  let closed = false;
  const dialog = openSheet('צילום קנייה', body, { onClose: () => { closed = true; for (const url of urls.values()) URL.revokeObjectURL(url); } });
  const files = [];
  const urls = new Map();

  const picker = h('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true, onChange: () => {
    for (const file of [...picker.files].slice(0, MAX_PHOTOS - files.length)) { files.push(file); urls.set(file, URL.createObjectURL(file)); }
    picker.value = '';
    showPhotos();
  } });

  function showPhotos(error = '') {
    if (closed) return;
    dialog.goBack = null;
    const read = h('button', { type: 'button', class: 'btn', onClick: readPhotos }, 'להמשיך');
    redraw(body,
      error && h('p', { class: 'error-text', role: 'alert' }, error),
      h('p', {}, 'מצלמים את הקבלה או את המוצרים. קבלה ארוכה אפשר לצלם בחלקים, עד 4 תמונות.'),
      files.length > 0 && h('div', { class: 'photo-row' }, files.map((file, index) => h('div', {}, h('img', { src: urls.get(file), alt: `תמונה ${index + 1}` }),
        iconButton('close', `להסיר את תמונה ${index + 1}`, () => { files.splice(index, 1); showPhotos(); })))),
      files.length < MAX_PHOTOS && h('button', { type: 'button', class: files.length ? 'btn second' : 'btn', onClick: () => picker.click() }, icon('camera'), files.length ? 'עוד תמונה' : 'לצלם או לבחור תמונה'),
      files.length > 0 && read,
      h('p', { class: 'small' }, 'התמונות נמחקות אחרי הקריאה. נשמרים רק המוצרים והמחירים.'), picker);
  }

  async function readPhotos() {
    redraw(body, h('p', { class: 'center', role: 'status' }, 'רגע, קורא את הקנייה. קבלה ארוכה יכולה לקחת עד דקה...'));
    const paths = [];
    try {
      for (const file of files) paths.push(await uploadPhoto(await shrinkPhoto(file, PHOTO_SIZE)));
      const result = await askAi('read_purchase', { photo_paths: paths, text: listNames().join(', ').slice(0, 2500) });
      if (!result.items.length) return showPhotos('לא הצלחתי לזהות מוצרים. אפשר לנסות תמונה קרובה וחדה יותר.');
      if (!closed) showCheck(result);
    } catch (error) {
      console.error(error);
      showPhotos(paths.length < files.length ? 'התמונה לא נשלחה. אפשר לנסות שוב.' : error.message.replace('אפשר להזין ידנית.', 'אפשר לנסות שוב, או לסמן וי ברשימה.'));
    } finally {
      for (const path of paths) removeFile(path);
    }
    return undefined;
  }

  function showCheck({ store, date, total, items }) {
    dialog.goBack = () => showPhotos();
    const names = listNames();
    const rows = items.map(({ instead_of: suggested, ...item }) => ({ item, enters: item.food, instead: insteadOf(shop, item, names, suggested), isOff: false }));
    const hasPrices = total !== null || items.some(({ paid }) => paid);
    const id = crypto.randomUUID();
    const storeInput = h('input', { type: 'text', maxlength: '60', placeholder: 'למשל: טיב טעם' });
    storeInput.value = store ?? '';
    const dateInput = h('input', { type: 'date', max: today() });
    dateInput.value = date ?? '';
    const totalInput = numberInput(total, { max: '20000' });
    const isFresh = () => !dateInput.value || dateInput.value >= addDays(today(), -FRESH_DAYS);

    const list = h('div', { class: 'lines' });
    const sumNote = h('p', { class: 'small' });
    const drawSum = () => {
      const sum = rows.reduce((all, { item }) => all + (item.paid ?? 0), 0);
      const all = readNumber(totalInput);
      sumNote.textContent = all && Math.abs(all - sum) > 1 ? `המוצרים יחד: ${shekels(sum)}. זה לא הסכום ששולם, אז כדאי לבדוק את המחירים.` : '';
      sumNote.hidden = !sumNote.textContent;
    };
    const drawList = () => {
      redraw(list, rows.map((row) => purchaseRow(shop, row, () => { drawList(); drawSum(); }, () => { rows.splice(rows.indexOf(row), 1); drawList(); drawSum(); })));
      drawSum();
    };
    totalInput.addEventListener('input', drawSum);

    let isInKitchen = false;
    const save = h('button', { type: 'button', class: 'btn' }, 'שמירה');
    const note = h('p', { class: 'small', role: 'status', hidden: true });
    let isSure = false;
    save.addEventListener('click', () => busy(save, async () => {
      const receipt = { id, bought_on: dateInput.value || null, store: storeInput.value.trim() || null, total: readNumber(totalInput), items: rows.map(({ item }) => item) };
      try {
        if (hasPrices && !isSure && (await loadReceipts()).some((other) => isSameReceipt(other, receipt))) {
          isSure = true;
          note.hidden = false;
          note.textContent = 'קבלה עם אותו סכום כבר שמורה. שמירה נוספת תכניס את הכול שוב.';
          return;
        }
        const entering = isFresh() ? rows.filter(({ enters }) => enters).map(({ item }) => item) : [];
        const off = rows.filter(({ isOff }) => isOff).map(({ instead }) => instead);
        if (!isInKitchen && (entering.length || off.length)) {
          if (!await change((kitchen) => { bringHome(kitchen, shop, entering, { leftOf, date: receipt.bought_on }); for (const name of off) dontBuy(kitchen, name); })) return;
          isInKitchen = true;
        }
        if (hasPrices) await saveReceipt(receipt);
        toast(entering.length ? `נכנסו למטבח: ${entering.length} מוצרים ✓` : 'הקבלה נשמרה ✓');
        onSaved();
        dialog.close();
      } catch (error) {
        console.error(error);
        saveFailed('הקבלה');
      }
    }));

    const freshNote = h('p', { class: 'small' });
    const drawFresh = () => { freshNote.textContent = isFresh() ? 'מה שמסומן ב-✓ נכנס למלאי. לחיצה על מוצר מתקנת אותו.' : 'הקנייה מלפני יותר משבוע, אז יישמרו רק המחירים.'; };
    dateInput.addEventListener('input', drawFresh);
    drawFresh();
    drawList();
    redraw(body,
      hasPrices && h('div', { class: 'three receipt-head' }, field('חנות', storeInput), field('תאריך', dateInput), field('שולם (₪)', totalInput)),
      hasPrices && !date && h('p', { class: 'small' }, 'לא ראיתי תאריך. אפשר להוסיף, או להשאיר ריק.'),
      freshNote, list, sumNote, note, save);
  }

  showPhotos();
}

// One product: ticked when it enters the home. Its name opens the numbers.
function purchaseRow(shop, row, onChange, onRemove) {
  const { item } = row;
  const known = productNamed(shop, nameAtHome(shop, item));
  const isUnits = Boolean(known?.piece) || (!known && !item.grams && item.count > 0);
  const grams = gramsBought(shop, item);
  const amount = known && grams ? gramsText(shop, known.name, grams) : item.grams ? `${item.grams} גרם` : item.count ? `${item.count} יח׳` : 'בלי כמות';
  const main = h('button', { type: 'button', class: 'row-main', 'aria-expanded': String(Boolean(row.isOpen)), onClick: () => { row.isOpen = !row.isOpen; onChange(); } },
    h('span', { class: 'row-name' }, item.name), h('small', {}, [row.enters && amount, item.paid && shekels(item.paid), !row.enters && 'לא נכנס למטבח'].filter(Boolean).join(' · ')));
  const box = checkbox(`נכנס למטבח: ${item.name}`, row.enters, () => { row.enters = !row.enters; onChange(); });
  return h('div', { class: 'purchase' },
    h('div', { class: 'row' }, h('span', { class: 'check-area' }, box), main, h('span', { class: 'end' }, icon('chevron'))),
    row.instead && h('button', { type: 'button', class: 'pill', 'aria-pressed': String(row.isOff), onClick: () => { row.isOff = !row.isOff; onChange(); } }, `${row.isOff ? '✓ ' : ''}קניתי במקום ${row.instead}${row.isOff ? ', יורד מהרשימה' : '?'}`),
    row.isOpen && editor(shop, row, isUnits, onChange, onRemove));
}

const unitsOf = (shop, item) => {
  const piece = productNamed(shop, nameAtHome(shop, item))?.piece;
  return piece ? Math.round(gramsBought(shop, item) / piece) : null;
};

function editor(shop, row, isUnits, onChange, onRemove) {
  const { item } = row;
  const name = h('input', { type: 'text', maxlength: '60' });
  name.value = item.name;
  const amount = numberInput(isUnits ? item.count ?? unitsOf(shop, item) : item.grams, { max: '50000' });
  const paid = numberInput(item.paid, { max: '5000' });
  // What is typed counts at once, also when the purchase is saved while this is still open
  const read = () => {
    const written = name.value.trim() || item.name;
    // Another name is another product, unless the list knows it
    if (written !== item.name) Object.assign(item, { name: written, product: productNamed(shop, nameAtHome(shop, { name: written, product: null }))?.name ?? null });
    if (!isUnits) item.grams = readNumber(amount);
    else item.count = readNumber(amount);
    item.paid = readNumber(paid);
  };
  for (const input of [name, amount, paid]) input.addEventListener('input', read);
  const done = h('button', { type: 'button', class: 'btn second', onClick: () => { row.isOpen = false; onChange(); } }, 'אישור');
  return h('div', { class: 'stack small-gap' }, field('מוצר', name),
    h('div', { class: 'two' }, field(isUnits ? 'כמות (יחידות)' : 'כמות (גרם)', amount), field('שולם (₪)', paid)),
    h('div', { class: 'two' }, done, h('button', { type: 'button', class: 'btn text', onClick: onRemove }, 'להסיר מהקנייה')));
}

export const receiptDate = (receipt) => (receipt.bought_on ? shortDate(receipt.bought_on) : 'בלי תאריך');

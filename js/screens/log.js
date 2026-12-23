// The panel for logging food: writing, photo, estimate card, correction and manual entry
import { EXTRA, SLOTS, addEntry, slotName, sumItems, timeOn, timeText } from '../calc.js';
import { photoUrl, removeFile, state, updateDay, uploadPhoto } from '../data.js';
import { askAi, shrinkPhoto } from '../ai.js';
import { nutrition } from '../meal-view.js';
import { busy, field, h, iconButton, numberInput, openSheet, readNumber, saveFailed, toast } from '../ui.js';

const emptyItem = () => ({ name: '', amount: '', calories: null, protein: null });

export function openLog({ date, slot, entry = null, file = null, replaces = false, onSaved }) {
  // photoPath is a photo that is already uploaded. It is deleted if the panel closes without saving.
  const draft = {
    text: '', place: entry?.place ?? 'home', source: entry?.source ?? 'text',
    photoPath: entry?.photo_path ?? null, estimated: entry?.estimated ?? false, saved: false,
  };
  const body = h('div', { class: 'stack' });
  let closed = false;
  const dialog = openSheet(slotName(slot), body, {
    onClose: () => {
      closed = true;
      if (!draft.saved && !entry && draft.photoPath) removeFile(draft.photoPath);
    },
  });
  const show = (...content) => { if (!closed) body.replaceChildren(...content.flat().filter(Boolean)); };
  const showWaiting = (message) => show(h('p', { class: 'center', role: 'status' }, message));

  function showWrite(message) {
    const input = h('textarea', { rows: '3', maxlength: '600', required: true, placeholder: 'למשל: חביתה משתי ביצים, פרוסת לחם וסלט' });
    input.value = draft.text;
    const submit = (event) => {
      event.preventDefault();
      draft.text = input.value.trim();
      if (draft.text) estimate();
    };
    show(
      message && h('p', { class: 'error-text', role: 'alert' }, message),
      h('form', { class: 'stack', onSubmit: submit },
        field('מה אכלת?', input, 'כדאי לכתוב גם כמויות'),
        h('button', { type: 'submit', class: 'btn' }, 'הערכת קלוריות')),
      h('button', { type: 'button', class: 'btn second', onClick: () => { draft.text = input.value.trim(); showManual(); } }, 'הזנה ידנית'),
      slot === EXTRA.id && h('button', { type: 'button', class: 'btn second', onClick: showMeals }, 'בחירה מהארוחות שלי'));
    input.focus();
  }

  // An extra meal can also be one of the meals of the menu
  function showMeals() {
    const pick = (meal) => {
      draft.source = 'bank';
      draft.estimated = true;
      showItems([{ name: meal.name, amount: 'מנה', calories: meal.calories, protein: meal.protein }]);
    };
    show(
      SLOTS.map(({ id, name }) => h('details', {}, h('summary', {}, name),
        h('ul', { class: 'rows' }, state.meals.filter((meal) => meal.meal_type === id).map((meal) =>
          h('li', {}, h('button', { type: 'button', class: 'meal-name', onClick: () => pick(meal) },
            h('span', { class: 'strong' }, meal.name), h('small', {}, nutrition(meal)))))))),
      h('button', { type: 'button', class: 'btn second', onClick: () => showWrite() }, 'חזרה'));
  }

  function showManual() {
    draft.source = draft.photoPath ? 'photo' : 'manual';
    draft.estimated = false;
    showItems([{ ...emptyItem(), name: draft.text }]);
  }

  function showAiError(message) {
    show(
      h('p', { class: 'error-text', role: 'alert' }, message),
      draft.text && h('p', {}, `כתבת: ${draft.text}`),
      h('button', { type: 'button', class: 'btn', onClick: showManual }, 'הזנה ידנית'),
      h('button', { type: 'button', class: 'btn second', onClick: () => estimate() }, 'ניסיון נוסף'));
  }

  async function estimate(clarification = null) {
    showWaiting('רגע, חושב...');
    draft.source = draft.photoPath ? 'photo' : 'text';
    try {
      const result = await askAi(draft.photoPath ? 'estimate_photo' : 'estimate_text', {
        text: draft.text, photo_path: draft.photoPath, clarification,
      });
      if (result.question) return showQuestion(result.question);
      draft.estimated = true;
      return showItems(result.items);
    } catch (error) {
      return showAiError(error.message);
    }
  }

  function showQuestion(question) {
    const input = h('input', { type: 'text', maxlength: '300', required: true });
    show(h('form', { class: 'stack', onSubmit: (event) => { event.preventDefault(); estimate({ question, answer: input.value.trim() }); } },
      field(question, input),
      h('button', { type: 'submit', class: 'btn' }, 'המשך')),
    h('button', { type: 'button', class: 'btn second', onClick: showManual }, 'הזנה ידנית'));
    if (!closed) input.focus();
  }

  async function startPhoto() {
    showWaiting('מעלה את התמונה...');
    let blob;
    try {
      blob = await shrinkPhoto(file);
    } catch {
      return showWrite('לא הצלחתי לפתוח את התמונה. אפשר לכתוב מה אכלת.');
    }
    try {
      const path = await uploadPhoto(blob);
      if (closed) { removeFile(path); return undefined; }
      draft.photoPath = path;
    } catch (error) {
      console.error(error);
      if (closed) return undefined;
      return show(
        h('p', { class: 'error-text', role: 'alert' }, 'התמונה לא נשמרה. בדקי את החיבור לאינטרנט.'),
        h('button', { type: 'button', class: 'btn', onClick: startPhoto }, 'ניסיון נוסף'),
        h('button', { type: 'button', class: 'btn second', onClick: () => showWrite() }, 'לכתוב במקום'));
    }
    return estimate();
  }

  function showItems(items) {
    const rows = [];
    const list = h('div', { class: 'stack' });
    const total = h('p', { class: 'total', 'aria-live': 'polite' });
    const updateTotal = () => {
      const sum = sumItems(rows.map((row) => row.read()));
      total.textContent = `סך הכול: ${Math.round(sum.calories)} קלוריות, ${Math.round(sum.protein)} גרם חלבון`;
    };
    const addRow = (item) => {
      const name = h('input', { type: 'text', maxlength: '120', required: true });
      name.value = item.name;
      const amount = h('input', { type: 'text', maxlength: '60' });
      amount.value = item.amount ?? '';
      const calories = numberInput(item.calories, { max: '5000', required: true, onInput: updateTotal });
      const protein = numberInput(item.protein, { max: '500', onInput: updateTotal });
      const row = {
        read: () => ({ name: name.value.trim(), amount: amount.value.trim(), calories: Math.round(readNumber(calories) || 0), protein: Math.round(readNumber(protein) || 0) }),
      };
      const box = h('fieldset', { class: 'item' }, h('legend', { class: 'sr-only' }, 'מאכל'),
        h('div', { class: 'item-head' }, field('מאכל', name), iconButton('trash', 'הסרת המאכל', () => {
          rows.splice(rows.indexOf(row), 1);
          box.remove();
          updateTotal();
        })),
        h('div', { class: 'three' }, field('כמות', amount), field('קלוריות', calories), field('חלבון (ג׳)', protein)));
      rows.push(row);
      list.append(box);
    };
    items.forEach(addRow);
    updateTotal();

    const place = h('div', { class: 'pills', role: 'group', 'aria-label': 'איפה אכלת' });
    const drawPlace = () => place.replaceChildren(...[['home', 'בבית'], ['out', 'בחוץ']].map(([id, name]) =>
      h('button', { type: 'button', class: 'pill', 'aria-pressed': String(draft.place === id), onClick: () => { draft.place = id; drawPlace(); } }, draft.place === id ? `✓ ${name}` : name)));
    drawPlace();

    const shownTime = timeText(entry?.time ?? new Date());
    const time = h('input', { type: 'time', required: true });
    time.value = shownTime;

    const saveButton = h('button', { type: 'submit', class: 'btn' }, 'שמירה');
    const save = (event) => {
      event.preventDefault();
      if (!rows.length) { toast('צריך להשאיר מאכל אחד לפחות.', true); return; }
      busy(saveButton, async () => {
        const fields = { items: rows.map((row) => row.read()), place: draft.place, source: draft.source, estimated: draft.estimated, photo_path: draft.photoPath };
        if (!entry || time.value !== shownTime) fields.time = timeOn(date, time.value);
        try {
          await updateDay(date, (day) => {
            const existing = entry && day.food_log.find((item) => item.id === entry.id);
            if (existing) Object.assign(existing, fields);
            else day.food_log = addEntry(day.food_log, { id: newId, slot, ...fields });
          });
          draft.saved = true;
          dialog.close();
          toast('נשמר ✓');
          onSaved();
        } catch (error) {
          console.error(error);
          saveFailed('הארוחה');
        }
      });
    };
    const newId = crypto.randomUUID();
    const photo = draft.photoPath && h('img', { class: 'photo', alt: 'התמונה של הארוחה' });
    if (photo) photoUrl(draft.photoPath).then((url) => { photo.src = url; }, () => photo.remove());

    show(photo, h('form', { class: 'stack', onSubmit: save },
      draft.estimated && h('p', {}, h('span', { class: 'tag' }, 'הערכה'), ' המספרים משוערים. אפשר לתקן לפני השמירה.'),
      list,
      h('button', { type: 'button', class: 'btn text', onClick: () => addRow(emptyItem()) }, '+ עוד מאכל'),
      total, field('מתי אכלת?', time), place,
      replaces && h('p', { class: 'small' }, 'הרישום יבוא במקום הארוחה שסימנת מהתפריט.'),
      h('div', { class: 'two' }, saveButton, h('button', { type: 'button', class: 'btn cancel', onClick: () => dialog.close() }, 'ביטול'))));
  }

  if (entry) showItems(entry.items);
  else if (file) startPhoto();
  else showWrite();
}

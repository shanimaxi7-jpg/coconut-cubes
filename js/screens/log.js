// The panel for logging food: writing, photo, estimate card, correction and manual entry
import { DAY_NAMES, DRINK, EXTRA, NIGHT, SLOTS, addEntry, isLateNight, nightDays, shortDate, slotName, sumItems, timeOn, timeText, weekday } from '../calc.js';
import { photoUrl, removeFile, state, updateDay, uploadPhoto } from '../data.js';
import { askAi, shrinkPhoto } from '../ai.js';
import { timesMore } from '../amounts.js';
import { nutrition } from '../meal-view.js';
import { busy, field, h, iconButton, numberInput, openSheet, readNumber, redraw, saveFailed, toast } from '../ui.js';

// Null when the assistant did not say it, and then it is worked out from the name
export const usesOfAll = (items) => (items.some((item) => item.uses) ? items.flatMap((item) => item.uses ?? []) : undefined);

const emptyItem = () => ({ name: '', amount: '', calories: null, protein: null });

// One food in the list. When its name or amount changes, its numbers follow: by the amount when that is
// possible, and otherwise by a new estimate when it is saved. Numbers that were typed by hand stay.
function foodRow(item, { byHand, onChange, onEstimate, onRemove }) {
  const name = h('input', { type: 'text', maxlength: '120', required: true });
  name.value = item.name;
  const amount = h('input', { type: 'text', maxlength: '60' });
  amount.value = item.amount ?? '';
  const calories = numberInput(item.calories, { max: '5000', required: true });
  const protein = numberInput(item.protein, { max: '500' });
  const note = h('div', { class: 'stack small-gap', 'aria-live': 'polite' });
  const say = (...content) => redraw(note, ...content);

  const read = () => ({
    name: name.value.trim(), amount: amount.value.trim(), calories: Math.round(readNumber(calories) || 0), protein: Math.round(readNumber(protein) || 0),
    ...(typed && { typed: true }), ...usesNow(),
  });
  // What the food took from the groceries at home. It follows the amount, and another food has none of its own.
  const usesNow = () => {
    const times = name.value.trim() !== base.name || !base.uses ? null : amount.value.trim() === base.amount ? 1 : timesMore(base.amount, amount.value.trim());
    return times === null ? {} : { uses: base.uses.map((use) => ({ name: use.name, grams: Math.round(use.grams * times) })) };
  };
  const setNumbers = (values) => {
    calories.value = values.calories === null ? '' : String(Math.round(values.calories));
    protein.value = values.protein === null ? '' : String(Math.round(values.protein));
    onChange();
  };
  let typed = Boolean(item.typed);
  let kept = byHand;
  let isStale = false;
  // The food that the numbers belong to
  let base = { name: name.value.trim(), amount: amount.value.trim(), calories: item.calories, protein: item.protein, uses: item.uses };

  const foodChanged = () => {
    const now = read();
    isStale = false;
    if (base.calories === null) return;
    const isSame = now.name === base.name && now.amount === base.amount;
    if (kept) { say(!isSame && h('small', {}, 'המספרים שנכתבו ביד לא השתנו. לעדכון לוחצים על "חישוב מחדש".')); return; }
    const times = isSame ? 1 : now.name === base.name ? timesMore(base.amount, now.amount) : null;
    setNumbers({ calories: base.calories * (times ?? 1), protein: (base.protein ?? 0) * (times ?? 1) });
    isStale = times === null;
    say(!isSame && h('small', {}, isStale ? 'הקלוריות והחלבון יחושבו מחדש בשמירה.' : 'המספרים עודכנו לפי הכמות.'));
  };
  const numbersTyped = () => {
    typed = true;
    kept = true;
    isStale = false;
    base = read();
    say();
    onChange();
  };
  name.addEventListener('input', foodChanged);
  amount.addEventListener('input', foodChanged);
  calories.addEventListener('input', numbersTyped);
  protein.addEventListener('input', numbersTyped);

  // Returns whether there are new numbers. After a failure the next save keeps the numbers as they are.
  const estimate = async (clarification = null) => {
    const food = read();
    isStale = false;
    if (!food.name) { say(h('small', { class: 'error-text' }, 'צריך לכתוב קודם מה אכלת.')); return false; }
    say(h('small', {}, 'רגע, חושב...'));
    try {
      const result = await askAi('estimate_text', { text: [food.name, food.amount].filter(Boolean).join(', '), clarification });
      if (result.question) {
        const answer = h('input', { type: 'text', maxlength: '300' });
        const next = h('button', { type: 'button', class: 'btn second', onClick: () => { if (answer.value.trim()) busy(next, () => estimate({ question: result.question, answer: answer.value.trim() })); } }, 'המשך');
        say(field(result.question, answer), next);
        return false;
      }
      typed = false;
      kept = false;
      setNumbers(sumItems(result.items));
      base = { ...read(), name: food.name, amount: food.amount, uses: usesOfAll(result.items) };
      say(h('small', {}, 'המספרים חושבו מחדש.'));
      onEstimate();
      return true;
    } catch (error) {
      say(h('small', { class: 'error-text' }, `${error.message} שמירה נוספת תשאיר את המספרים כמו שהם.`));
      return false;
    }
  };

  const again = h('button', { type: 'button', class: 'btn text', onClick: () => busy(again, () => estimate()) }, 'חישוב מחדש');
  const view = h('fieldset', { class: 'item' }, h('legend', { class: 'sr-only' }, 'מאכל'),
    h('div', { class: 'item-head' }, field('מאכל', name), iconButton('trash', 'הסרת המאכל', () => { view.remove(); onRemove(); })),
    h('div', { class: 'three' }, field('כמות', amount), field('קלוריות', calories), field('חלבון (ג׳)', protein)),
    note, again);
  return { view, read, refresh: async () => !isStale || estimate() };
}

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
    const input = h('textarea', { rows: '3', maxlength: '600', required: true, placeholder: slot === DRINK.id ? 'למשל: כוס מיץ תפוזים' : 'למשל: חביתה משתי ביצים, פרוסת לחם וסלט' });
    input.value = draft.text;
    const submit = (event) => {
      event.preventDefault();
      draft.text = input.value.trim();
      if (draft.text) estimate();
    };
    show(
      message && h('p', { class: 'error-text', role: 'alert' }, message),
      h('form', { class: 'stack', onSubmit: submit },
        field(slot === DRINK.id ? 'מה שתית?' : 'מה אכלת?', input, 'כדאי לכתוב גם כמויות'),
        h('button', { type: 'submit', class: 'btn' }, 'הערכת קלוריות')),
      h('button', { type: 'button', class: 'btn second', onClick: () => { draft.text = input.value.trim(); showManual(); } }, 'הזנה ידנית'),
      [EXTRA.id, NIGHT.id].includes(slot) && h('button', { type: 'button', class: 'btn second', onClick: showMeals }, 'בחירה מהארוחות שלי'));
    input.focus();
  }

  // An extra meal can also be one of the meals of the menu
  function showMeals() {
    const pick = (meal) => {
      draft.source = 'bank';
      draft.estimated = true;
      showItems([{ name: meal.name, amount: 'מנה', calories: meal.calories, protein: meal.protein }], showMeals);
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
    // What was already filled in goes back with it, so nothing has to be typed again
    showItems([{ ...emptyItem(), name: draft.text }], (items) => {
      draft.text = items.map((item) => [item.name, item.amount].filter(Boolean).join(', ')).filter(Boolean).join('\n').slice(0, 600);
      if (draft.photoPath) estimate();
      else showWrite();
    });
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

  // back: what "previous" does, when there is a step to go back to
  function showItems(items, back = null) {
    const rows = [];
    const list = h('div', { class: 'stack' });
    const total = h('p', { class: 'total', 'aria-live': 'polite' });
    const updateTotal = () => {
      const sum = sumItems(rows.map((row) => row.read()));
      total.textContent = `סך הכול: ${Math.round(sum.calories)} קלוריות, ${Math.round(sum.protein)} גרם חלבון`;
    };
    const addRow = (item) => {
      const row = foodRow(item, { byHand: Boolean(item.typed) || !draft.estimated, onChange: updateTotal, onEstimate: () => { draft.estimated = true; }, onRemove: () => {
        rows.splice(rows.indexOf(row), 1);
        updateTotal();
      } });
      rows.push(row);
      list.append(row.view);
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

    // A night meal after midnight belongs to the day that is ending, unless it is changed here
    const nights = nightDays(date, entry?.time ?? new Date());
    let day = date;
    const isNight = () => slot === NIGHT.id && isLateNight(time.value);
    const dayChoice = h('div', {});
    const drawDays = () => redraw(dayChoice, isNight() && h('div', { class: 'pills', role: 'group', 'aria-label': 'לאיזה יום לרשום' }, nights.map((option) =>
      h('button', { type: 'button', class: 'pill', 'aria-pressed': String(day === option), onClick: () => { day = option; drawDays(); } }, `יום ${DAY_NAMES[weekday(option)]}, ${shortDate(option)}`))));
    time.addEventListener('input', () => { if (!isNight()) day = date; drawDays(); });
    drawDays();

    const saveButton = h('button', { type: 'submit', class: 'btn' }, 'שמירה');
    const save = (event) => {
      event.preventDefault();
      if (!rows.length) { toast('צריך להשאיר מאכל אחד לפחות.', true); return; }
      busy(saveButton, async () => {
        // Food that was changed gets new numbers first. If that fails, its row says so and nothing is saved yet.
        for (const row of rows) if (!await row.refresh()) return;
        if (closed) return;
        updateTotal();
        const fields = { items: rows.map((row) => row.read()), place: draft.place, source: draft.source, estimated: draft.estimated, photo_path: draft.photoPath };
        if (!entry || time.value !== shownTime) fields.time = timeOn(isNight() ? nights[1] : date, time.value);
        try {
          await updateDay(day, (next) => {
            const existing = entry && next.food_log.find((item) => item.id === entry.id);
            if (existing) Object.assign(existing, fields);
            else next.food_log = addEntry(next.food_log, { ...(entry ?? { id: newId, slot }), ...fields });
          });
          // It is saved on the other day first, so it is never lost
          if (entry && day !== date) await updateDay(date, (next) => { next.food_log = next.food_log.filter((item) => item.id !== entry.id); });
          draft.saved = true;
          dialog.close();
          toast(`נשמר${day === date ? '' : ` ליום ${DAY_NAMES[weekday(day)]}`} ✓ ${Math.round(sumItems(fields.items).calories)} קלוריות`);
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

    show(photo, back && h('button', { type: 'button', class: 'btn text', onClick: () => back(rows.map((row) => row.read())) }, 'הקודם'), h('form', { class: 'stack', onSubmit: save },
      draft.estimated && h('p', {}, h('span', { class: 'tag' }, 'הערכה'), ' המספרים משוערים. אפשר לתקן לפני השמירה.'),
      list,
      h('button', { type: 'button', class: 'btn text', onClick: () => addRow(emptyItem()) }, '+ עוד מאכל'),
      total, field(slot === DRINK.id ? 'מתי שתית?' : 'מתי אכלת?', time), dayChoice, place,
      replaces && h('p', { class: 'small' }, 'הרישום יבוא במקום הארוחה שסימנת מהתפריט.'),
      h('div', { class: 'two' }, saveButton, h('button', { type: 'button', class: 'btn cancel', onClick: () => dialog.close() }, 'ביטול'))));
  }

  if (entry) showItems(entry.items);
  else if (file) startPhoto();
  else showWrite();
}

// The panel for logging food: writing, photo, estimate card, correction and manual entry
import { DAY_NAMES, DRINK, EXTRA, NIGHT, SLOTS, addEntry, isLateNight, nightDays, shortDate, slotName, sumItems, timeOn, timeText, weekday } from '../calc.js';
import { photoUrl, removeFile, state, updateDay, updateKitchen, uploadPhoto } from '../data.js';
import { boxText, clearMatch, fridgeMatches, hasBox, moveBoxes, takeFrom } from '../from-fridge.js';
import { askAi, shrinkPhoto } from '../ai.js';
import { autoProtein } from '../auto-protein.js';
import { shakeIn } from '../food-kinds.js';
import { timesMore } from '../amounts.js';
import { nutrition } from '../meal-view.js';
import { forgetUnsaved, keepUnsaved } from '../unsaved.js';
import { busy, field, h, iconButton, numberInput, openSheet, readNumber, redraw, saveFailed, toast } from '../ui.js';
import { askWhatIsLeft } from './left.js';

// Null when the assistant did not say it, and then it is worked out from the name
export const usesOfAll = (items) => (items.some((item) => item.uses) ? items.flatMap((item) => item.uses ?? []) : undefined);

const emptyItem = () => ({ name: '', amount: '', calories: null, protein: null });

// How long after the last letter a changed food gets new numbers
const PAUSE = 1200;

// One food in the list. When its name or amount changes, its numbers follow by themselves: by the amount when
// that is possible, and otherwise by a new estimate. byItself is false in an empty row of the manual entry.
// boxes: gives the dishes in the fridge that it can come from. isNew: a clear match is chosen by itself.
function foodRow(item, { byHand, byItself, boxes, isNew, onChange, onEstimate, onRemove }) {
  const name = h('input', { type: 'text', maxlength: '120', required: true });
  name.value = item.name;
  const amount = h('input', { type: 'text', maxlength: '60' });
  amount.value = item.amount ?? '';
  const calories = numberInput(item.calories, { max: '5000' });
  const protein = numberInput(item.protein_missing ? null : item.protein, { max: '500' });
  const note = h('div', { class: 'stack small-gap', 'aria-live': 'polite' });
  const again = h('button', { type: 'button', class: 'btn text', onClick: () => busy(again, () => estimate(null, true)) }, 'חישוב מחדש');
  const isEmpty = () => readNumber(calories) === null;
  const say = (...content) => {
    redraw(note, ...content);
    again.hidden = !kept && !gaveUp && (byItself || !isEmpty());
  };

  const read = () => ({
    name: name.value.trim(), amount: amount.value.trim(), calories: Math.round(readNumber(calories) || 0), protein: Math.round(readNumber(protein) || 0),
    ...(typed && { typed: true }), ...((typed || auto.isOwn()) && { protein_typed: auto.isOwn() }), ...(auto.isMissing() && { protein_missing: true }), ...usesNow(), ...(chosenBox() && { box: takeFrom(chosenBox(), amount.value) }),
  });

  // The dish in the fridge that this food came from. One tap changes it.
  const boxArea = h('div', { class: 'pills' });
  let isPicked = !isNew;
  let boxId = isNew ? clearMatch(boxes(), item.name)?.id ?? null : item.box?.id ?? null;
  const chosenBox = () => boxes().find(({ id }) => id === boxId) ?? null;
  const drawBoxes = () => redraw(boxArea, fridgeMatches(boxes(), name.value.trim()).slice(0, 3).map(({ item: box }) => {
    const isOn = box.id === boxId;
    const text = boxText(takeFrom(box, amount.value), box);
    const title = `${isOn ? '✓ ' : ''}מהמקרר: ${text}${isOn ? '' : '?'}`;
    return h('button', { type: 'button', class: 'pill', 'aria-pressed': String(isOn), 'aria-label': `מהמקרר: ${box.name}`, onClick: () => { isPicked = true; boxId = isOn ? null : box.id; drawBoxes(); } }, title);
  }));
  name.addEventListener('input', () => { if (!isPicked) boxId = clearMatch(boxes(), name.value.trim())?.id ?? null; });
  for (const input of [name, amount]) input.addEventListener('input', () => drawBoxes());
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
  // Before it was written down who typed the protein, it was typed together with the calories
  const hasOwnProtein = item.protein_typed ?? Boolean(item.typed && item.protein > 0);
  const auto = autoProtein({
    food: () => [name.value.trim(), amount.value.trim()].filter(Boolean).join(', '), calories, protein, isOwn: hasOwnProtein,
    from: item.calories > 0 && !item.protein_missing && (item.protein > 0 || !item.typed) ? { calories: item.calories, protein: item.protein ?? 0 } : null,
    say: (text) => say(h('small', {}, text)), onFill: () => { base.protein = readNumber(protein); onChange(); },
  });
  // The numbers are Shani's own, not an estimate
  let kept = byHand;
  let isStale = false;
  let gaveUp = false;
  // A question that was not answered holds the next save once, so it is not missed
  let isAsking = false;
  // Every change makes the answer that is on its way too old
  let run = 0;
  let pending = null;
  let timer;
  // The food that the numbers belong to
  let base = { name: name.value.trim(), amount: amount.value.trim(), calories: item.calories, protein: item.protein, uses: item.uses };

  const cancel = () => {
    run += 1;
    pending = null;
    clearTimeout(timer);
    auto.stop();
    isStale = false;
    gaveUp = false;
    isAsking = false;
  };
  // Numbers that were typed before the rest of the food was filled in belong to it
  const isFillingIn = (now) => kept && (!base.name || (now.name === base.name && !base.amount));

  const foodChanged = () => {
    const now = read();
    cancel();
    if (now.name === base.name && now.amount === base.amount) {
      if (base.calories !== null) setNumbers(base);
      say();
      auto.schedule();
      return;
    }
    if (!now.name || (base.calories === null && !byItself) || isFillingIn(now)) { say(); if (kept) auto.foodTyped(); return; }
    const times = base.calories !== null && now.name === base.name ? timesMore(base.amount, now.amount) : null;
    if (times !== null) {
      setNumbers({ calories: base.calories * times, protein: base.protein === null ? null : base.protein * times });
      auto.schedule();
      say(h('small', {}, 'המספרים עודכנו לפי הכמות.'));
      return;
    }
    isStale = true;
    say(h('small', {}, 'המספרים יתעדכנו עוד רגע.'));
    // In a new row the amount usually comes next, so it waits until the row is left
    if (base.calories !== null || now.amount) timer = setTimeout(start, PAUSE);
  };
  const numbersTyped = (change) => {
    cancel();
    typed = !isEmpty();
    kept = typed;
    say();
    change();
    base = { ...read(), calories: readNumber(calories), protein: readNumber(protein) };
    onChange();
  };
  name.addEventListener('input', foodChanged);
  amount.addEventListener('input', foodChanged);
  calories.addEventListener('input', () => numbersTyped(auto.caloriesTyped));
  protein.addEventListener('input', () => numbersTyped(auto.proteinTyped));

  const start = () => {
    clearTimeout(timer);
    pending ??= estimate();
    return pending;
  };

  // noQuestion: the button was pressed, so numbers are expected even when the amount is not exact.
  // Returns whether the row is ready to be saved. After a failure the next save keeps the numbers as they are.
  const estimate = async (clarification = null, noQuestion = false) => {
    const food = read();
    // Protein that was typed without calories stays
    const ownProtein = auto.isOwn() && isEmpty() ? readNumber(protein) : null;
    const wasOwn = auto.isOwn();
    cancel();
    const mine = run;
    if (!food.name) { say(h('small', { class: 'error-text' }, 'צריך לכתוב קודם מה אכלת.')); return false; }
    say(h('small', {}, 'רגע, מחשב...'));
    try {
      const result = await askAi('estimate_text', { text: [food.name, food.amount].filter(Boolean).join(', '), clarification, no_question: noQuestion });
      if (mine !== run) return true;
      if (result.question) {
        const answer = h('input', { type: 'text', maxlength: '300' });
        const next = h('button', { type: 'button', class: 'btn second', onClick: () => { if (answer.value.trim()) busy(next, () => estimate({ question: result.question, answer: answer.value.trim() })); } }, 'המשך');
        gaveUp = true;
        isAsking = !noQuestion;
        say(h('small', {}, 'המספרים עוד לא השתנו. חסר פרט אחד. בלי לענות אפשר ללחוץ על "חישוב מחדש".'), field(result.question, answer), next);
        return false;
      }
      const own = kept && base.calories !== null && { calories: base.calories, protein: base.protein };
      typed = false;
      kept = false;
      const fresh = sumItems(result.items);
      setNumbers({ ...fresh, protein: ownProtein ?? fresh.protein });
      auto.set(fresh, ownProtein !== null);
      base = { ...read(), name: food.name, amount: food.amount, uses: usesOfAll(result.items) };
      say(h('small', {}, 'המספרים חושבו מחדש.'), own && h('button', { type: 'button', class: 'btn text', onClick: () => { setNumbers(own); numbersTyped(() => { auto.set(fresh, wasOwn); auto.caloriesTyped(); }); } }, `להחזיר ל-${own.calories} קלוריות`));
      onEstimate();
      return true;
    } catch (error) {
      if (mine !== run) return true;
      gaveUp = true;
      say(h('small', { class: 'error-text' }, isEmpty() ? error.message : `${error.message} שמירה תשאיר את המספרים כמו שהם.`));
      return false;
    } finally {
      if (mine === run) pending = null;
    }
  };

  // Before saving. Missing numbers are estimated now, and a question is never a reason not to save.
  // Whatever stops the save is said on the screen, because a save that does nothing looks as if it worked.
  const refresh = async () => {
    if (!name.value.trim()) { toast('עוד לא נשמר. צריך לכתוב מה אכלת.', true); return false; }
    if (pending) await pending;
    if ((isAsking || isStale || isEmpty()) && !await estimate(null, true)) {
      toast(isEmpty() ? 'עוד לא נשמר, כי החישוב לא הצליח. אפשר לנסות שוב, או לכתוב את הקלוריות.' : 'עוד לא נשמר. המספרים לא התעדכנו, ושמירה נוספת תשאיר אותם כמו שהם.', true);
      return false;
    }
    if (isEmpty()) return false;
    await auto.settle();
    return true;
  };

  const view = h('fieldset', { class: 'item' }, h('legend', { class: 'sr-only' }, 'מאכל'),
    h('div', { class: 'item-head' }, field('מאכל', name), iconButton('trash', 'הסרת המאכל', () => { cancel(); view.remove(); onRemove(); })),
    h('div', { class: 'three' }, field('כמות', amount), field('קלוריות', calories), field('חלבון (ג׳)', protein)),
    boxArea, note, again);
  view.addEventListener('focusout', (event) => {
    if (view.contains(event.relatedTarget)) return;
    if (isStale) { start(); return; }
    auto.fill();
    if (isFillingIn(read())) base = { ...base, name: name.value.trim(), amount: amount.value.trim() };
  });
  say();
  drawBoxes();
  auto.schedule();
  // Numbers that are still missing stay missing, and not zero
  const readUnsaved = () => ({ ...read(), ...(isEmpty() && { calories: null }), protein: readNumber(protein) });
  return { view, read, readUnsaved, refresh, drawBoxes };
}

// The dishes of a meal leave the fridge when it is saved, and come back when it is corrected or deleted
export async function takeBoxes(before, after) {
  try {
    await updateKitchen((kitchen) => moveBoxes(kitchen, before, after));
  } catch (error) {
    console.error(error);
    saveFailed('המקרר');
  }
}

// inPanel: it was opened from the panel of the meal, which shows by itself what to ask about the fridge
// unsaved: a meal that was not saved the last time, to go on with it
export function openLog({ date, slot, entry = null, file = null, replaces = false, inPanel = false, unsaved = null, onSaved }) {
  // photoPath is a photo that is already uploaded. It is deleted if the panel closes without saving.
  const draft = {
    text: '', place: entry?.place ?? 'home', source: entry?.source ?? 'text',
    photoPath: entry?.photo_path ?? null, estimated: entry?.estimated ?? false, saved: false, ...unsaved,
  };
  // The same id until it is saved, so trying again after a lost connection does not save it twice
  const newId = unsaved?.id ?? crypto.randomUUID();
  // Every step of a new meal is kept, until it is saved or cancelled
  let isKept = Boolean(unsaved);
  const keep = (values = {}) => {
    if (entry || draft.saved) return;
    isKept = true;
    const { text, place, source, estimated, photoPath } = draft;
    keepUnsaved({ id: newId, date, slot, text, place, source, estimated, photoPath, items: null, time: new Date().toISOString(), ...values });
  };
  const cancel = () => { isKept = false; forgetUnsaved(); dialog.close(); };
  const body = h('div', { class: 'stack' });
  let closed = false;
  const dialog = openSheet(slotName(slot), body, {
    onClose: () => {
      closed = true;
      if (draft.saved || entry) return;
      if (isKept) { toast('הארוחה עוד לא נשמרה. היא מחכה לך ב"היום שלי".', true); onSaved(); } else if (draft.photoPath) removeFile(draft.photoPath);
    },
  });
  // back: what "הקודם" does in this step. Without it the panel closes.
  const show = (...content) => showStep(null, ...content);
  const showStep = (back, ...content) => { dialog.goBack = back; if (!closed) body.replaceChildren(...content.flat().filter(Boolean)); };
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
    showStep(() => showWrite(),
      SLOTS.map(({ id, name }) => h('details', {}, h('summary', {}, name),
        h('ul', { class: 'rows' }, state.meals.filter((meal) => meal.meal_type === id).map((meal) =>
          h('li', {}, h('button', { type: 'button', class: 'meal-name', onClick: () => pick(meal) },
            h('span', { class: 'strong' }, meal.name), h('small', {}, nutrition(meal)))))))));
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

  // A photo has no step of writing before it
  const toWriting = () => (draft.photoPath ? null : () => showWrite());

  function showAiError(message) {
    showStep(toWriting(),
      h('p', { class: 'error-text', role: 'alert' }, message),
      draft.text && h('p', {}, `כתבת: ${draft.text}`),
      h('button', { type: 'button', class: 'btn', onClick: showManual }, 'הזנה ידנית'),
      h('button', { type: 'button', class: 'btn second', onClick: () => estimate() }, 'ניסיון נוסף'));
  }

  async function estimate(clarification = null) {
    keep();
    showWaiting('רגע, חושב...');
    draft.source = draft.photoPath ? 'photo' : 'text';
    try {
      const result = await askAi(draft.photoPath ? 'estimate_photo' : 'estimate_text', {
        text: draft.text, photo_path: draft.photoPath, clarification,
      });
      if (result.question) return showQuestion(result.question);
      draft.estimated = true;
      // The panel was closed while waiting, so the answer is kept with the meal
      if (closed) { keep({ items: result.items }); onSaved(); return undefined; }
      return showItems(result.items, toWriting());
    } catch (error) {
      return showAiError(error.message);
    }
  }

  function showQuestion(question) {
    const input = h('input', { type: 'text', maxlength: '300', required: true });
    showStep(toWriting(), h('form', { class: 'stack', onSubmit: (event) => { event.preventDefault(); estimate({ question, answer: input.value.trim() }); } },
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
    // What this meal already took from the fridge can be chosen again
    const kitchen = structuredClone(state.profile.kitchen);
    if (entry) moveBoxes(kitchen, entry.items, []);
    const boxes = () => (draft.place === 'home' && slot !== DRINK.id && !entry?.box ? kitchen.items : []);
    const list = h('div', { class: 'stack' });
    const total = h('p', { class: 'total', 'aria-live': 'polite' });
    const updateTotal = () => {
      const sum = sumItems(rows.map((row) => row.read()));
      total.textContent = `סך הכול: ${Math.round(sum.calories)} קלוריות, ${Math.round(sum.protein)} גרם חלבון`;
    };
    const addRow = (item) => {
      const row = foodRow(item, { byHand: Boolean(item.typed) || (!draft.estimated && item.calories !== null), byItself: draft.estimated || item.calories !== null, boxes, isNew: !entry || !entry.items.includes(item), onChange: updateTotal, onEstimate: () => { draft.estimated = true; }, onRemove: () => {
        rows.splice(rows.indexOf(row), 1);
        updateTotal();
      } });
      rows.push(row);
      list.append(row.view);
    };
    items.forEach(addRow);
    updateTotal();
    const keepRows = () => { if (rows.some((row) => row.read().name)) keep({ items: rows.map((row) => row.readUnsaved()), time: timeOn(date, time.value || shownTime) }); };

    const place = h('div', { class: 'pills', role: 'group', 'aria-label': 'איפה אכלת' });
    const drawPlace = () => place.replaceChildren(...[['home', 'בבית'], ['out', 'בחוץ']].map(([id, name]) =>
      h('button', { type: 'button', class: 'pill', 'aria-pressed': String(draft.place === id), onClick: () => { draft.place = id; drawPlace(); for (const row of rows) row.drawBoxes(); } }, draft.place === id ? `✓ ${name}` : name)));
    drawPlace();

    const shownTime = timeText(entry?.time ?? unsaved?.time ?? new Date());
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
        const dish = shakeIn(draft.text, fields.items);
        keep({ items: fields.items, time: timeOn(date, time.value) });
        if (!entry || time.value !== shownTime) fields.time = timeOn(isNight() ? nights[1] : date, time.value);
        try {
          await updateDay(day, (next) => {
            const existing = next.food_log.find((item) => item.id === (entry?.id ?? newId));
            if (existing) Object.assign(existing, fields);
            else next.food_log = addEntry(next.food_log, { ...(entry ?? { id: newId, slot, ...(dish && { dish }) }), ...fields });
          });
          // It is saved on the other day first, so it is never lost
          if (entry && day !== date) await updateDay(date, (next) => { next.food_log = next.food_log.filter((item) => item.id !== entry.id); });
          draft.saved = true;
          if (!entry) forgetUnsaved();
          dialog.close();
          const lacksProtein = fields.items.some((item) => item.protein_missing);
          toast(`נשמר${day === date ? '' : ` ליום ${DAY_NAMES[weekday(day)]}`} ✓ ${Math.round(sumItems(fields.items).calories)} קלוריות${lacksProtein ? '. החלבון לא חושב, אפשר להשלים אותו בארוחה' : ''}`);
          if (hasBox(entry?.items ?? []) || hasBox(fields.items)) await takeBoxes(entry?.items ?? [], fields.items);
          onSaved();
          if (!inPanel) await askWhatIsLeft(fields.items.map(({ box }) => box?.id), onSaved);
        } catch (error) {
          console.error(error);
          if (draft.saved) onSaved();
          else saveFailed('הארוחה');
        }
      });
    };
    const photo = draft.photoPath && h('img', { class: 'photo', alt: 'התמונה של הארוחה' });
    if (photo) photoUrl(draft.photoPath).then((url) => { photo.src = url; }, () => photo.remove());

    showStep(back && (() => back(rows.map((row) => row.read()))), photo, h('form', { class: 'stack', onSubmit: save, onInput: keepRows },
      draft.estimated && h('p', {}, h('span', { class: 'tag' }, 'הערכה'), ' המספרים משוערים. אפשר לתקן לפני השמירה.'),
      list,
      h('button', { type: 'button', class: 'btn text', onClick: () => addRow(emptyItem()) }, '+ עוד מאכל'),
      total, field(slot === DRINK.id ? 'מתי שתית?' : 'מתי אכלת?', time), dayChoice, place,
      replaces && h('p', { class: 'small' }, 'הרישום יבוא במקום הארוחה שסימנת מהתפריט.'),
      h('div', { class: 'two' }, saveButton, h('button', { type: 'button', class: 'btn cancel', onClick: () => { if (entry) dialog.close(); else cancel(); } }, 'ביטול'))));
    keepRows();
  }

  if (entry) showItems(entry.items);
  else if (unsaved?.items) showItems(unsaved.items, toWriting());
  else if (unsaved?.photoPath) estimate();
  else if (file) startPhoto();
  else showWrite();
}

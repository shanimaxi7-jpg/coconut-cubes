// My kitchen: a picture of the fridge and the freezer with what is inside, and the groceries at home
import { EXTRA, NIGHT, SLOTS, DAY_NAMES, shortDate, sumItems, today, weekday } from '../calc.js';
import { askAi } from '../ai.js';
import { autoProtein } from '../auto-protein.js';
import { nutrition } from '../meal-view.js';
import { comingMenus, eatPortion, loadShop, readyKitchen, state, stockNow, updateKitchen } from '../data.js';
import { PLACES, byGroup, groceryName, groupOf, placeOf, productIn, productNamed, removeGrocery, setPlace, setToBuy } from '../groceries.js';
import { endingGroceries, keepOfBox, keepingOf, kindOf, setMark } from '../keeping.js';
import { gramsIn, gramsText, gramsWritten, shopGrams, leftText as stockText, putAtHome, rememberCooked } from '../stock.js';
import { dishNumbers, isFood } from '../day-plan.js';
import { boxPicture } from '../food-pictures.js';
import { KINDS, STATES, edible, freshness, goodUntil, isFrozen, moveTo, shelf, suggestedKeep } from '../kitchen.js';
import { busy, field, h, icon, numberInput, openChoices, openFrom, openSheet, readNumber, redraw, saveFailed, screenHead, toast } from '../ui.js';
import { foodTabs } from './food-tabs.js';
import { askWhatIsLeft } from './left.js';
import { usesOfAll } from './log.js';
import { isLittle } from '../leftovers.js';
import { fridgePicture, kitchenPages, pantryPicture, pantryShelves } from './shelves.js';

const PAGES = ['kitchen', 'pantry'];
// Meals that were cooked yesterday for today too
let cookedAhead = [];

// page: 0 is the fridge with the freezer, 1 is the pantry
export async function renderKitchen(page) {
  const [shop, { ready }] = await Promise.all([readyKitchen(), comingMenus()]);
  cookedAhead = ready;
  const [cold, dry] = [h('div'), h('div')];

  const change = async (mutate) => {
    try {
      if (mutate) await updateKitchen(mutate);
      return true;
    } catch (error) {
      console.error(error);
      saveFailed();
      return false;
    } finally {
      draw();
    }
  };
  const draw = () => {
    redraw(cold, fridge(shop, change));
    redraw(dry, pantry(shop, change));
  };
  draw();

  let shownPage = page;
  const top = h('div');
  const { view, goTo } = kitchenPages([cold, dry], (next) => {
    shownPage = next;
    // The address follows the swipe, so the same page opens again
    history.replaceState(null, '', `#${PAGES[next]}`);
    drawTabs();
  });
  const drawTabs = () => redraw(top, foodTabs(PAGES[shownPage], (id) => {
    if (PAGES.includes(id)) goTo(PAGES.indexOf(id));
    else location.hash = id;
  }));
  drawTabs();
  // The place can be set only when the page has a width
  if (page) new ResizeObserver((_, observer) => { if (view.clientWidth) { observer.disconnect(); goTo(page, true); } }).observe(view);
  // The button adds to the page that is shown
  const add = h('button', { type: 'button', class: 'head-button', 'aria-label': 'להכניס אוכל', onClick: () => (shownPage ? openGrocery(shop, change) : openForm(null, change, null, () => openGrocery(shop, change))) }, icon('plus'), h('span', {}, 'להכניס'));
  return h('div', { class: 'screen kitchen' }, screenHead('המטבח שלי', add), top, view);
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
  return `${item.state === 'thawed' && item.kind !== 'cooked' ? 'לבשל' : 'טוב'} עד ${dayText(until, now)}, ${clock(until)}`;
}

// The same for a grocery. It is always an estimate, unless the date is from the package.
export function keepText({ until, state: freshState, why }, now = new Date()) {
  const about = why === 'printed' ? '' : ' בערך';
  if (!until) return 'סגור: לפי התאריך על האריזה';
  if (why === 'frozen') return `עדיף עד ${fullDate(until)}`;
  if (freshState === 'over') return why === 'printed' ? `התאריך עבר: ${dayText(until, now)}` : `לפי ההערכה הזמן עבר: ${dayText(until, now)}`;
  return `טוב${about} עד ${dayText(until, now)}`;
}

// What the estimate is based on
function whyText({ why, started, isSafety }, row) {
  const day = (time) => dayText(new Date(time));
  return {
    cut: () => `הערכה למה שנחתך ${day(started)}. מה ששלם מחזיק יותר.`,
    opened: () => `הערכה, לפי זה שנפתח ${day(started)}`,
    thawed: () => 'הערכה, לפי זמן ההפשרה',
    bought: () => (isSafety ? 'הערכה מיום הקנייה, לשמירה במקרר ולא במקפיא' : `הערכה, לפי זה שנקנה ${day(row.fresh ?? row.since)}`),
    printed: () => 'לפי התאריך שעל האריזה',
    frozen: () => 'זה עניין של טעם, ולא של בטיחות.',
  }[why]?.();
}

function sinceText(item) {
  const since = new Date(item.since);
  const verb = { cooked: 'נכנס למקרר', thawed: 'הופשר', frozen: 'נכנס למקפיא' }[item.state];
  return isFrozen(item) ? `${verb} ${fullDate(since)}, ${clock(since)}` : `${verb} ${dayText(since)}, ${clock(since)}`;
}

// ---- The picture ----

function fridge(shop, change) {
  const { names, openProduct, stateOf } = groceries(shop, change);
  const boxes = Object.fromEntries(['cooked', 'thawed', 'frozen'].map((place) => [place, shelf(state.profile.kitchen.items, [place])]));
  return fridgePicture({ ...boxes, cold: names('fridge'), icy: names('freezer') }, (name) => groupOf(shop, name), (item) => box(item, change), openProduct, stateOf, (title, list, view) => {
    openChoices(title, h('div', { class: 'all-food' }, list.map(view)));
  });
}

const portionsText = ({ portions }) => (portions === 1 ? 'נשארה מנה אחת' : `נשארו ${portions} מנות`);
export const leftText = (item) => [item.portions > 0 ? portionsText(item) : isLittle(item) && 'נשאר קצת', untilText(item)].filter(Boolean).join(' · ');
const portionNumbers = (item) => `למנה: ${nutrition({ calories: item.calories, protein: item.protein ?? 0 })}`;

// Short enough for a shelf. The whole text is read aloud, and is shown when the box is opened.
function shortUntil(item, now = new Date()) {
  const until = goodUntil(item);
  if (freshness(item, now) === 'over') return 'עבר';
  const day = isoDay(until);
  if (isFrozen(item)) return `עד ${until.getMonth() + 1}/${String(until.getFullYear()).slice(2)}`;
  return `עד ${day === isoDay(now) ? clock(until) : dayText(until, now).split(', ').at(-1)}`;
}

function box(item, change) {
  return h('button', {
    type: 'button', class: `food-box ${freshness(item)}`,
    'aria-label': [item.name, leftText(item)].filter(Boolean).join('. '),
    onClick: () => openItem(item, change),
  },
  h('img', { src: boxPicture(item), alt: '' }),
  h('span', { class: 'food-label' }, h('span', { class: 'food-name' }, item.name), h('small', {}, shortUntil(item))),
  item.portions > 0 && h('span', { class: 'food-count' }, `×${item.portions}`));
}

function openItem(item, change) {
  const again = () => openItem(item, change);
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
  const canEat = edible([item]).length > 0;
  const dialog = openSheet(item.name, h('div', { class: 'stack' },
    h('p', {}, sinceText(item)),
    h('p', { class: 'strong' }, untilText(item)),
    isLittle(item) && !item.portions && h('p', {}, 'נשאר קצת'),
    item.portions > 0 && h('p', {}, [portionsText(item), Number.isFinite(item.calories) && portionNumbers(item)].filter(Boolean).join(' · ')),
    item.recipe && h('p', { class: 'small' }, `מה נכנס: ${item.recipe}`),
    canEat && h('button', { type: 'button', class: 'btn', onClick: () => { dialog.close(); openFrom(again, () => chooseSlot(item, change)); } }, 'אכלתי מנה'),
    isFrozen(item) && h('p', { class: 'small' }, 'במקפיא הזמן הוא לשמירה על הטעם, ולא עניין של בטיחות.'),
    isFrozen(item) && act('הפשרתי', move('thawed'), 'עבר למקרר, והזמן מתחיל עכשיו ✓', 'btn'),
    act('נגמר', (kitchen) => { kitchen.items = kitchen.items.filter(({ id }) => id !== item.id); }, 'הוצאתי מהרשימה ✓', isFrozen(item) || canEat ? 'btn second' : 'btn'),
    item.state === 'cooked' && freshness(item) !== 'over' && act('העברתי למקפיא', move('frozen'), 'עבר למקפיא ✓', 'btn second'),
    h('button', { type: 'button', class: 'btn text', onClick: () => { dialog.close(); openFrom(again, () => openForm(item, change)); } }, 'עריכה')));
}

// ---- Eating a portion ----

const ALL_MEALS = [...SLOTS, EXTRA, NIGHT];

function chooseSlot(item, change) {
  const dialog = openSheet('לאיזו ארוחה?', h('div', { class: 'stack' }, h('p', {}, [item.name, Number.isFinite(item.calories) && portionNumbers(item)].filter(Boolean).join(' · ')),
    ALL_MEALS.map((slot) => {
      const button = h('button', { type: 'button', class: 'btn second', onClick: () => busy(button, async () => {
        if (await eatDish(today(), slot.id, item, { onAnswered: () => change() })) dialog.close();
        await change();
      }) }, slot.name);
      return button;
    })));
}

// A dish that was saved without numbers is estimated when it is eaten: from what went into it, or from similar food
async function numbersOf(item) {
  const similar = dishNumbers(item, state.history, state.meals);
  if (similar && (!similar.isRough || !item.recipe)) return similar;
  try {
    const text = [`מנה אחת של ${item.name}`, item.recipe && `בכל הכמות שהכנתי, שמספיקה לכמה מנות: ${item.recipe}`].filter(Boolean).join('. ').slice(0, 600);
    const { items, question } = await askAi('estimate_text', { text });
    if (!question && items?.length) return { ...sumItems(items), isRough: true };
  } catch (error) {
    console.error(error);
  }
  return similar;
}

async function saveChange(mutate) {
  try {
    await updateKitchen(mutate);
    return true;
  } catch (error) {
    console.error(error);
    saveFailed();
    return false;
  }
}

// Returns whether it was saved. inPanel: the panel of the meal is open and shows by itself what to ask.
export async function eatDish(date, slot, item, { inPanel = false, onAnswered } = {}) {
  const numbers = await numbersOf(item);
  if (!numbers) {
    openForm(item, saveChange, 'לא הצלחתי להעריך את המנה. אפשר להשלים כאן קלוריות, ואז לסמן שאכלת.');
    return false;
  }
  const calories = Math.round(numbers.calories);
  try {
    await eatPortion(date, slot, item, { calories, protein: Math.round(numbers.protein) });
  } catch (error) {
    console.error(error);
    toast('המנה לא נרשמה. אולי היא כבר נאכלה, או שאין חיבור לאינטרנט.', true);
    return false;
  }
  toast(numbers.isRough ? `${item.name}: נרשם לפי הערכה, ${calories} קלוריות ✓` : `${item.name}: נוסף ליום ✓`);
  if (!inPanel) await askWhatIsLeft([item.id], onAnswered);
  return true;
}

// Opened from a meal in "My day"
export async function openPortions(date, slot, onSaved, { inPanel = false } = {}) {
  const shop = await loadShop();
  const boxes = edible(state.profile.kitchen.items).filter((item) => isFood(shop, item));
  const pick = async (item) => {
    if (await eatDish(date, slot.id, item, { inPanel, onAnswered: onSaved })) dialog.close();
    onSaved();
  };
  const dialog = openSheet(`מהמקרר (${slot.name})`, h('div', { class: 'stack' }, boxes.length
    ? h('ul', { class: 'rows' }, boxes.map((item) => {
      const button = h('button', { type: 'button', class: 'meal-name', onClick: () => busy(button, () => pick(item)) },
        h('span', { class: 'strong' }, item.name),
        h('small', {}, Number.isFinite(item.calories) ? portionNumbers(item) : 'הקלוריות יוערכו ברישום'),
        h('small', {}, leftText(item)));
      return h('li', {}, button);
    }))
    : [h('p', {}, 'אין כרגע מנות מוכנות במקרר. כשאת מבשלת, רשמי ב"המטבח שלי" תחת "בישלתי" כמה מנות יצאו, והן יופיעו כאן.'),
      h('a', { class: 'btn', href: '#kitchen', onClick: () => dialog.close() }, 'למטבח שלי')]));
}

// ---- Adding and editing ----

// The value of a date and time field is in the time of the device
const forInput = (date) => `${isoDay(date)}T${date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;

// What went into the pot, how many portions it makes and the numbers of one portion. All of it is optional.
// nameOf: gives the name of the dish
function portionFields(item, nameOf) {
  const isNew = !item?.portions;
  const text = h('textarea', { rows: '3', maxlength: '450', placeholder: 'למשל: קילו חזה עוף, 2 כוסות אורז, 2 בצלים, 3 כפות שמן זית' });
  text.value = item?.recipe ?? '';
  const portions = numberInput(item?.portions ?? null, { min: '1', max: '40', step: '1', inputmode: 'numeric' });
  const calories = numberInput(item?.calories ?? null, { max: '5000', step: '1' });
  const protein = numberInput(item?.protein ?? null, { max: '500', step: '1' });
  const answerArea = h('div', { class: 'stack', 'aria-live': 'polite' });
  const say = (message, style = 'error-text') => redraw(answerArea, h('p', { class: style }, message));
  // How many portions the whole pot made, also after some of them were eaten
  const made = () => (isNew ? readNumber(portions) : item.made ?? item.portions);

  // The numbers belong to this recipe. They follow it by themselves when it changes.
  let base = text.value.trim();
  let typed = Boolean(item?.typed);
  let pot = null;
  let gaveUp = false;
  let isAsking = false;
  // A change makes the answer that is on its way too old
  let run = 0;
  let pending = null;
  const isStale = () => {
    const recipe = text.value.trim();
    if (gaveUp || !recipe || !(made() > 0)) return false;
    // Numbers that were typed before the recipe belong to it
    if (typed) return Boolean(base) && recipe !== base;
    return recipe !== base || readNumber(calories) === null;
  };
  const auto = autoProtein({
    food: () => (text.value.trim() ? `מנה אחת של ${nameOf()}, שבסיר שלה יש: ${text.value.trim()}` : nameOf()), calories, protein,
    isOwn: item?.protein_typed ?? Boolean(item?.typed && item.protein !== null), from: item?.calories > 0 && Number.isFinite(item.protein) ? { calories: item.calories, protein: item.protein } : null,
    say: (message) => say(message, 'small'),
  });
  const share = () => {
    calories.value = String(Math.round(pot.calories / made()));
    protein.value = String(Math.round(pot.protein / made()));
    auto.set({ calories: pot.calories / made(), protein: pot.protein / made() });
  };
  const cancel = () => {
    run += 1;
    pending = null;
    auto.stop();
    gaveUp = false;
    isAsking = false;
  };
  const start = () => (pending ??= estimate());
  text.addEventListener('input', () => {
    cancel();
    if (isStale()) say('הקלוריות והחלבון יתעדכנו עוד רגע.', 'small');
    else redraw(answerArea);
  });
  portions.addEventListener('input', () => { if (isNew && pot && !typed && made() > 0) share(); });
  for (const [input, change] of [[calories, auto.caloriesTyped], [protein, auto.proteinTyped]]) input.addEventListener('input', () => { cancel(); redraw(answerArea); change(); typed = readNumber(calories) !== null; });
  // The field was left, so the recipe is complete
  for (const input of [text, portions]) input.addEventListener('change', () => { if (isStale()) start(); });

  const estimate = async (clarification = null) => {
    const recipe = text.value.trim();
    cancel();
    const mine = run;
    if (!recipe || !(made() > 0)) { say('צריך לכתוב מה נכנס וכמה מנות יצאו.'); return false; }
    say('רגע, מחשב...', 'small');
    try {
      const result = await askAi('estimate_text', { text: `בישלתי סיר שלם. להעריך את כל הכמות יחד, ולא מנה אחת. מה נכנס: ${recipe}`, clarification });
      if (mine !== run) return true;
      if (result.question) { gaveUp = true; isAsking = true; ask(result.question); return false; }
      pot = { ...sumItems(result.items), uses: usesOfAll(result.items) };
      share();
      base = recipe;
      typed = false;
      say(`הערכה לכל הסיר: ${nutrition({ calories: Math.round(pot.calories), protein: Math.round(pot.protein) })}. חילקתי ל-${made()} מנות, ואפשר לתקן.`, 'small');
      return true;
    } catch (error) {
      if (mine !== run) return true;
      gaveUp = true;
      say(`${error.message} שמירה תשאיר את המספרים כמו שהם.`);
      return false;
    } finally {
      if (mine === run) pending = null;
    }
  };
  const refresh = async () => {
    if (isAsking) {
      isAsking = false;
      toast('יש שאלה על מה שנכנס לסיר. שמירה נוספת תשאיר את המספרים כמו שהם.', true);
      return false;
    }
    while (pending || isStale()) {
      if (!await start()) { isAsking = false; return false; }
    }
    await auto.settle();
    return true;
  };
  const ask = (question) => {
    const answer = h('input', { type: 'text', maxlength: '300' });
    const next = h('button', { type: 'button', class: 'btn second', onClick: () => { if (answer.value.trim()) busy(next, () => estimate({ question, answer: answer.value.trim() })); } }, 'המשך');
    redraw(answerArea, field(question, answer), next);
  };
  const button = h('button', { type: 'button', class: 'btn second', onClick: () => busy(button, () => estimate()) }, 'חישוב קלוריות למנה');

  return {
    refresh,
    view: h('div', { class: 'stack' },
      field('מה נכנס לסיר? (לא חובה)', text, 'כדאי לכתוב גם כמויות'),
      field(isNew ? 'כמה מנות יצאו? (לא חובה)' : 'כמה מנות נשארו?', portions),
      button, answerArea,
      h('div', { class: 'two' }, field('קלוריות למנה', calories), field('חלבון למנה (ג׳)', protein))),
    // What went into the pot, when the assistant said it about this recipe
    uses: () => (pot && text.value.trim() === base ? pot.uses : null) ?? null,
    read: () => ({
      recipe: text.value.trim(), portions: readNumber(portions) || null, made: made() || null,
      calories: readNumber(calories), protein: readNumber(protein), typed, ...(typed && { protein_typed: auto.isOwn() }),
    }),
  };
}

// openOther: opens the sheet for food without a date
function openForm(item, change, message = null, openOther = null) {
  const draft = item ? { ...item } : { state: 'cooked', kind: 'cooked', since: new Date().toISOString(), keep: suggestedKeep('cooked', 'cooked') };
  const name = h('input', { type: 'text', required: true, maxlength: '60', value: item?.name ?? '', placeholder: 'למשל: מרק עדשים' });
  // The kind and the time follow the name, until they are chosen by hand
  let isChosen = Boolean(item);
  name.addEventListener('input', () => {
    if (isChosen) return;
    const text = name.value.trim();
    if (draft.state !== 'cooked') draft.kind = kindOf(text) ?? 'other';
    suggest();
    draw();
  });
  const suggest = () => { keep.value = String((draft.state !== 'frozen' && keepOfBox(name.value.trim())) || suggestedKeep(draft.state, draft.kind)); };
  const since = h('input', { type: 'datetime-local', required: true, value: forInput(new Date(draft.since)) });
  const keep = numberInput(draft.keep, { onInput: () => { isChosen = true; }, min: '1', max: '36', step: '1', required: true, inputmode: 'numeric' });
  const choices = h('div', { class: 'stack' });
  const keepArea = h('div');
  const portionArea = h('div');
  const portion = portionFields(item, () => name.value.trim());
  const button = h('button', { type: 'submit', class: 'btn' }, 'שמירה');

  const pills = (label, list, key) => h('div', { class: 'pills', role: 'group', 'aria-label': label }, list.map((option) => {
    const pressed = draft[key] === option.id;
    return h('button', { type: 'button', class: 'pill', 'aria-label': option.name, 'aria-pressed': String(pressed), onClick: () => {
      draft[key] = option.id;
      if (key === 'kind') isChosen = true;
      if (draft.state === 'cooked') draft.kind = 'cooked';
      else if (key === 'state' && !isChosen) draft.kind = kindOf(name.value) ?? 'other';
      suggest();
      draw();
    } }, pressed ? `✓ ${option.name}` : option.name);
  }));
  const draw = () => {
    redraw(choices, pills('מה עשית', STATES, 'state'), draft.state !== 'cooked' && pills('מה זה', KINDS, 'kind'));
    redraw(portionArea, draft.kind === 'cooked' && portion.view);
    redraw(keepArea, field(isFrozen(draft) ? 'כמה חודשים זה טוב' : 'כמה ימים זה טוב', keep, 'זו הצעה, ואפשר לשנות.'));
  };
  draw();

  const save = (event) => {
    event.preventDefault();
    if (!name.value.trim()) { name.value = ''; name.reportValidity(); return; }
    busy(button, async () => {
      if (draft.kind === 'cooked' && !await portion.refresh()) return;
      if (!dialog.open) return;
      const saved = { id: item?.id ?? crypto.randomUUID(), name: name.value.trim(), state: draft.state, kind: draft.kind, since: new Date(since.value).toISOString(), keep: readNumber(keep), ...(draft.kind === 'cooked' && portion.read()) };
      // What was answered about the leftovers stays while it is the same dish
      if (item?.rest && (saved.recipe ?? '') === (item.recipe ?? '')) saved.rest = item.rest;
      const shop = await loadShop();
      const done = await change((kitchen) => {
        kitchen.items = [...kitchen.items.filter(({ id }) => id !== saved.id), saved];
        if (saved.kind === 'cooked') rememberCooked(kitchen, shop, state.meals, saved, portion.uses());
      });
      if (done) { dialog.close(); toast(untilText(saved)); }
    });
  };
  const dialog = openSheet(item ? 'עריכה' : 'מה נכנס?', h('form', { class: 'stack', onSubmit: save },
    message && h('p', { class: 'strong' }, message),
    choices, field('מה זה', name), portionArea, field('מתי', since), keepArea, button,
    openOther && h('button', { type: 'button', class: 'btn text', onClick: () => { dialog.close(); openFrom(() => openForm(item, change, message, openOther), openOther); } }, 'משהו בלי תאריך, כמו ביצים או חלב')));
}

// ---- Groceries at home ----

// "6 eggs" or "500 grams of tofu". Without an amount it is a whole pack, or only that there is some.
function readGrocery(shop, text) {
  const found = productIn(shop, text);
  const grams = found && gramsIn(text, found);
  if (grams) return { name: found.name, grams: gramsWritten(text) ? shopGrams(found, grams) : grams };
  const name = groceryName(shop, text);
  return { name, grams: productNamed(shop, name)?.pack ?? null };
}

// It stays open, because there is often more than one thing to add
function openGrocery(shop, change) {
  const input = h('input', { type: 'text', required: true, maxlength: '300', placeholder: 'למשל: 6 ביצים, 500 גרם עדשים' });
  const button = h('button', { type: 'submit', class: 'btn' }, 'הוספה');
  const add = (event) => {
    event.preventDefault();
    const found = input.value.split(/[,\n]/).map((part) => readGrocery(shop, part)).filter(({ name }) => name);
    if (!found.length) return;
    busy(button, async () => {
      if (await change((kitchen) => { for (const { name, grams } of found) putAtHome(kitchen, name, grams, 'hand'); })) {
        input.value = '';
        toast(`${found.map(({ name, grams }) => `${name}${grams ? `, ${gramsText(shop, name, grams)}` : ''}`).join(' · ')} ✓`);
      }
    });
  };
  openSheet('מה יש בבית?', h('form', { class: 'add-line', onSubmit: add }, field('יש לי בבית', input), button));
}

// Where it came from, so nothing on the shelves is a riddle
const SOURCES = { list: 'סימנת וי ברשימת הקניות', hand: 'הוספת בעצמך', fixed: 'עדכנת כמות', before: 'סימנת וי או הוספת בעצמך', photo: 'מקבלה או מתמונה ששלחת' };

const dateText = (time) => (time === '9999' ? 'להיום' : shortDate(isoDay(new Date(time))));

// How much is left of one grocery, what took from it, and a way to correct it.
// more: buttons under it, which close it when they return true.
export function openStock(shop, change, name, more = []) {
  const row = stockNow(cookedAhead).find((other) => other.name === name);
  const product = productNamed(shop, name);
  const unit = product?.piece ?? 1;
  const input = numberInput(row && row.left !== null ? Math.round((row.left / unit) * 2) / 2 : null, { required: true, max: '20000', step: 'any' });
  const save = h('button', { type: 'submit', class: 'btn' }, 'שמירה');
  const correct = (event) => {
    event.preventDefault();
    busy(save, async () => {
      const grams = readNumber(input) * unit;
      const keep = row && keepingOf(shop, state.profile.kitchen, row);
      const correctIt = (kitchen) => {
        putAtHome(kitchen, name, grams, 'fixed');
        // What was open before the correction is still open
        if (keep?.started && grams <= row.left) setMark(kitchen, name, { opened: keep.started });
      };
      if (await change((kitchen) => (grams ? correctIt(kitchen) : removeGrocery(kitchen, name)))) { dialog.close(); toast(grams ? `${name}: ${gramsText(shop, name, grams)} ✓` : `${name}: לא בבית ✓`); }
    });
  };
  const act = ({ label, action, style }) => {
    const choice = h('button', { type: 'button', class: style, onClick: () => busy(choice, async () => { if (await action(name)) dialog.close(); }) }, label);
    return choice;
  };
  const label = unit === 1 ? 'כמה יש עכשיו? (גרם)' : `כמה יש עכשיו? (${product.many ?? 'יחידות'})`;
  const dialog = openSheet(name, h('div', { class: 'stack' },
    row && h('p', { class: 'strong' }, row.left === null ? 'יש בבית, בלי כמות.' : `נשאר בערך: ${stockText(shop, row)}`),
    SOURCES[row?.from] && h('p', { class: 'small' }, `${SOURCES[row.from]}, ${dateText(row.since)}`),
    row && !row.isBox && keepLines(shop, change, row, () => { if (dialog.open) { dialog.close(); openFrom(dialog.reopen, () => openStock(shop, change, name, more)); } }),
    row?.uses.length > 0 && h('ul', { class: 'list small' }, row.uses.slice(0, 4).map((use) => h('li', {}, `${dateText(use.time)} · ${use.food}: ${gramsText(shop, name, use.grams)}`))),
    !row?.isBox && h('form', { class: 'add-line', onSubmit: correct }, field(label, input), save),
    more.map(act)));
}

// Until when it is good, with one tap for what cannot be known from the log. redrawSheet: opens the sheet again.
function keepLines(shop, change, row, redrawSheet) {
  const keep = keepingOf(shop, state.profile.kitchen, row);
  if (!keep) return null;
  const mark = async (button, value) => busy(button, async () => { if (await change((kitchen) => setMark(kitchen, row.name, value))) redrawSheet(); });
  const word = { cut: 'חתוך', opened: 'פתוח' }[keep.canStart];
  const start = word && h('button', { type: 'button', class: 'pill', 'aria-pressed': String(Boolean(keep.started)), onClick: () => mark(start, { opened: keep.started ? null : new Date().toISOString() }) },
    keep.started ? `✓ ${word}` : { cut: 'חתכתי היום', opened: 'פתחתי היום' }[keep.canStart]);
  const date = keep.hasDate && h('input', { type: 'date', value: keep.best ?? '', 
    // On the iPhone a date changes with every turn of the wheel, so it is saved when the field is left
    onBlur: () => { if (date.value !== (keep.best ?? '')) mark(date, { best: date.value || null }); } });
  return h('div', { class: 'keep-lines' },
    h('p', { class: `strong ${keep.state}` }, keepText(keep)),
    keep.until && h('p', { class: 'small' }, whyText(keep, row)),
    (start || date) && h('div', { class: 'pills' }, start, date && h('label', { class: 'pill keep-date' }, 'תאריך על האריזה', date)));
}

// The names of the groceries at home, by where they are, and the sheets that open from them
function groceries(shop, change) {
  const rows = stockNow(cookedAhead).filter(({ isBox }) => !isBox);
  const names = (place) => rows.map((row) => row.name)
    .filter((name) => placeOf(shop, state.profile.kitchen, name) === place).sort((a, b) => a.localeCompare(b, 'he'));
  const shelves = () => pantryShelves(names('cupboard'), (name) => groupOf(shop, name));
  const finish = async (name) => {
    const done = await change((kitchen) => setToBuy(kitchen, name));
    if (done) toast(`${name}: ברשימת הקניות ✓`);
    return done;
  };
  const remove = (name) => change((kitchen) => removeGrocery(kitchen, name));
  const move = (place) => async (name) => {
    const done = await change((kitchen) => setPlace(shop, kitchen, name, place.id));
    if (done) toast(`${name}: ${place.in} ✓`);
    return done;
  };

  const openProduct = (name) => {
    const now = placeOf(shop, state.profile.kitchen, name);
    openStock(shop, change, name, [
      { label: 'נגמר, להוסיף לרשימת הקניות', action: finish, style: 'btn second' },
      ...PLACES.filter(({ id }) => id !== now).map((place) => ({ label: `להעביר ${place.to}`, action: move(place), style: 'btn second' })),
      { label: 'למחוק בלי לקנות', action: remove, style: 'btn text' },
    ]);
  };
  const states = new Map(endingGroceries(shop, state.profile.kitchen, rows).map(({ name, keep }) => [name, { state: keep.state, text: keepText(keep) }]));
  return { rows, names, shelves, openProduct, stateOf: (name) => states.get(name), openAll: () => openHomeList(shop, change) };
}

function homeText(shop, row) {
  const keep = keepingOf(shop, state.profile.kitchen, row);
  return [stockText(shop, row), keep?.state === 'soon' && `עד ${dayText(keep.until)}`, keep?.state === 'over' && 'לפי ההערכה הזמן עבר'].filter(Boolean).join(' · ');
}

// Everything at home with how much is left, by topic, with a search. Made for standing in the shop.
export function openHomeList(shop, change) {
  const search = h('input', { type: 'search', maxlength: '40', 'aria-label': 'חיפוש במה שיש בבית', placeholder: 'חיפוש, למשל: עדשים' });
  const list = h('div', { class: 'stack' });
  const draw = () => {
    const wanted = search.value.trim();
    const rows = stockNow(cookedAhead).filter(({ name }) => name.includes(wanted));
    redraw(list, rows.length
      ? h('div', { class: 'shop-groups' }, byGroup(rows, shop).map((group) => h('section', {}, h('h3', {}, group.name),
        h('ul', { class: 'home-list' }, group.lines.map((row) => h('li', {}, h('button', { type: 'button', onClick: () => openStock(shop, async (mutate) => { const done = await change(mutate); draw(); return done; }, row.name, []) },
          h('span', {}, row.name), h('small', {}, homeText(shop, row)))))))))
      : h('p', { class: 'strong' }, wanted ? `${wanted}: לא רשום שיש בבית.` : 'עוד לא רשום כלום.'));
  };
  search.addEventListener('input', draw);
  draw();
  openSheet('מה כבר יש בבית', h('div', { class: 'stack' }, search, list, h('p', { class: 'small' }, 'הכמויות בערך. לחיצה על מוצר מתקנת.')));
}

function pantry(shop, change) {
  const { rows, shelves, openProduct, openAll, stateOf } = groceries(shop, change);
  return pantryPicture(shelves(), rows.length, openProduct, openAll, stateOf);
}

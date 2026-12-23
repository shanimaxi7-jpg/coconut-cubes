import { DAY_NAMES, DRINK, EXTRA, SLOTS, addDays, addEntry, byTime, dayTotals, daysBetween, isForTomorrow, isReadyFrom, isReplaced, isSkipped, progress, shortDate, sumItems, timeOn, timeText, today, weekday, weightProgress } from '../calc.js';
import { currentWeight, getDay, removeFile, state, updateDay, updateKitchen } from '../data.js';
import { boxPicture, mealPicture } from '../food-pictures.js';
import { nutrition } from '../meal-view.js';
import { checkbox, field, h, iconButton, openSheet, redraw, saveFailed, screenHead } from '../ui.js';
import { returnPortion, urgentItems } from '../kitchen.js';
import { openPortions, untilText } from './kitchen.js';
import { drinksCard } from './drinks.js';
import { finishCard } from './finish.js';
import { openLog } from './log.js';
import { DOUBLE, READY, openMeal, swapButton } from './menu.js';
import { ideasBand } from './suggest.js';
import { openSweet } from './sweet.js';
import { activitiesCard, makeupCard, workoutBody } from './workouts.js';

// Only one meal shows its buttons: the next one, or the one that was tapped. undefined: the next, null: none.
let opened;

export async function renderToday() {
  opened = undefined;
  const date = today();
  await getDay(date);
  const screen = h('div', { class: 'screen' });

  const draw = async () => {
    const [before, day, after] = await Promise.all([-1, 0, 1].map((away) => getDay(addDays(date, away))));
    const cooking = (slot) => (isReadyFrom(before, day, slot, state.meals, date) ? READY : isForTomorrow(day, after, slot, state.meals) ? DOUBLE : null);
    const ideas = await ideasBand({
      day, ready: SLOTS.map(({ id }) => id).filter((id) => cooking(id) === READY),
      left: Math.round(state.profile.calorie_target - dayTotals(day.food_log).calories), onSaved: mealSaved,
    });
    const shown = opened === undefined ? SLOTS.find(({ id }) => !day.food_log.some((entry) => entry.slot === id))?.id : opened;
    const toggle = (id) => { opened = id === shown ? null : id; draw(); };
    redraw(screen,
      screenHead('היום שלי', {
        start: h('span', { class: 'portrait' }, h('img', { src: 'images/logo-woman.webp', alt: '' })),
        end: h('span', { class: 'head-date' }, `יום ${DAY_NAMES[weekday(date)]}, ${shortDate(date)}`),
      }),
      h('div', { class: 'top' }, beachWindow(date), numbers(day)),
      eatFirst(),
      h('section', { class: 'meals', 'aria-label': 'ארוחות היום' },
        SLOTS.map((slot) => mealRow(day, slot, { cooking: cooking(slot.id), isOpen: slot.id === shown, toggle: () => toggle(slot.id), change, draw, onSaved: mealSaved })),
        extraMeals(day, change, draw)),
      ideas,
      drinksCard(day, change, draw, (entry) => loggedEntry(day, entry, change, draw)),
      h('section', { class: 'card stack' }, workoutBody(day, change)),
      activitiesCard(day, change),
      makeupCard(day, change),
      h('div', { class: 'stack' },
        h('button', { type: 'button', class: 'btn big sweet', onClick: () => openSweet(date, draw) }, 'בא לי מתוק'),
        finishCard(day, draw)));
  };
  // After a meal is logged, the next one opens
  const mealSaved = () => { opened = undefined; return draw(); };

  // Every change is saved first and then drawn, so the screen always shows what is saved
  const change = async (mutate) => {
    try {
      await updateDay(date, mutate);
      return true;
    } catch (error) {
      console.error(error);
      saveFailed();
      return false;
    } finally {
      await draw();
    }
  };

  await draw();
  return screen;
}

// Food in the fridge that is close to its limit, or past it
function eatFirst() {
  const items = urgentItems(state.profile.kitchen.items);
  if (!items.length) return null;
  return h('a', { class: 'eat-first', href: '#kitchen' },
    h('h2', { class: 'h3' }, 'לשים לב במקרר'),
    items.map((item) => h('p', {}, h('img', { src: boxPicture(item), alt: '' }), h('span', {}, h('strong', {}, item.name), ` · ${untilText(item)}`))));
}

// The window to the beach, with the way to the goal on its sill
function beachWindow(date) {
  const { profile } = state;
  const left = daysBetween(date, profile.target_date);
  const { total, lost } = weightProgress(profile, currentWeight());
  const days = left > 1 ? `נשארו ${left} ימים` : left === 1 ? 'נשאר יום אחד' : left === 0 ? 'היום תאריך היעד' : 'תאריך היעד עבר';
  const weight = lost >= 0 ? `ירדתי ${lost} מתוך ${total} ק"ג` : `${-lost} ק"ג מעל המשקל ההתחלתי`;
  return h('section', { 'aria-label': 'היעד שלי' },
    h('div', { class: 'window' }, h('img', { src: 'images/window.webp', alt: '' })),
    h('p', { class: 'sill' }, h('strong', {}, days), h('strong', {}, weight)));
}

// Eating more protein than the target is fine, so it is not shown as going over
function numbers(day) {
  const totals = dayTotals(day.food_log);
  const { calorie_target: target, protein_target: proteinTarget } = state.profile;
  const { over, left } = progress(totals.calories, target);
  const count = Math.abs(left).toLocaleString('he-IL');
  const goal = target.toLocaleString('he-IL');
  const protein = Math.round(totals.protein);
  return h('section', { class: 'numbers', 'aria-live': 'polite', 'aria-label': 'קלוריות וחלבון' },
    h('p', { class: 'sr-only' }, `${over ? 'חריגה של' : 'נשארו'} ${count} קלוריות מתוך ${goal}. ${protein} מתוך ${proteinTarget} גרם חלבון.`),
    h('p', { class: 'calories', 'aria-hidden': 'true' }, h('span', { class: 'big-number' }, count), h('span', {}, h('span', {}, over ? 'חריגה' : 'נשארו'), h('span', {}, 'קלוריות'), h('span', {}, `${over ? 'מעל' : 'מתוך'} ${goal}`))),
    h('p', { class: 'protein', 'aria-hidden': 'true' }, h('span', { class: 'middle-number' }, String(protein)), h('span', {}, `מתוך ${proteinTarget}`), h('span', {}, `גרם חלבון${protein >= proteinTarget ? ' ✓' : ''}`)));
}

// Before logging: the suggestion of the menu. After logging something else: only what was eaten.
function mealRow(day, slot, { cooking, isOpen, toggle, change, draw, onSaved }) {
  const meal = day.menu[slot.id];
  const entries = day.food_log.filter((entry) => entry.slot === slot.id);
  const own = entries.filter((entry) => entry.source !== 'menu' && entry.items.length);
  const tick = entries.find((entry) => entry.source === 'menu');
  const ticked = Boolean(tick);
  const replaced = isReplaced(day.food_log, slot.id);
  const isFree = entries.some((entry) => entry.free_meal);

  const save = (mutate) => { opened = undefined; return change(mutate); };
  const toggleMenu = () => save((next) => {
    const index = next.food_log.findIndex((entry) => entry.slot === slot.id && entry.source === 'menu');
    if (index >= 0) next.food_log.splice(index, 1);
    else {
      next.food_log = addEntry(next.food_log, {
        id: crypto.randomUUID(), slot: slot.id, source: 'menu', place: 'home', estimated: true, photo_path: null, time: new Date().toISOString(),
        items: [{ name: meal.name, amount: 'מנה', calories: meal.calories, protein: meal.protein }],
      });
    }
  });

  const skip = () => save((next) => {
    next.food_log = addEntry(next.food_log, { id: crypto.randomUUID(), slot: slot.id, items: [], source: 'skipped', place: 'home', estimated: false, photo_path: null, time: new Date().toISOString() });
  });
  const unskip = () => save((next) => { next.food_log = next.food_log.filter((entry) => entry.slot !== slot.id || entry.source !== 'skipped'); });

  const log = (file = null) => openLog({ date: day.date, slot: slot.id, file, replaces: ticked && !replaced, onSaved });
  const picker = h('input', {
    type: 'file', accept: 'image/*', hidden: true,
    onChange: () => { if (picker.files[0]) log(picker.files[0]); picker.value = ''; },
  });
  const list = own.sort(byTime).map((entry) => loggedEntry(day, entry, change, draw));
  const free = weekday(day.date) === 6 && (isOpen || isFree) && freeMeal(day, slot, isFree, change);

  if (isSkipped(day.food_log, slot.id)) {
    return h('article', { class: 'meal' },
      h('div', { class: 'meal-row meal-title' }, h('h3', { class: 'grow' }, slot.name), h('span', {}, 'לא אכלתי'),
        h('button', { type: 'button', class: 'btn text', 'aria-label': `ביטול הדילוג, ${slot.name}`, onClick: unskip }, 'ביטול')),
      list);
  }

  if (replaced) {
    return h('article', { class: 'meal' },
      h('div', { class: 'meal-row meal-title' },
        h('button', { type: 'button', class: 'meal-name', 'aria-label': `${slot.name}, בוצע. אפשרויות`, 'aria-expanded': String(isOpen), onClick: toggle }, h('h3', {}, slot.name)),
        h('span', { class: 'flower' })),
      list,
      isOpen && h('div', { class: 'actions' },
        action('להוסיף עוד', `להוסיף עוד, ${slot.name}`, () => log()),
        action('לצלם', `לצלם עוד, ${slot.name}`, () => picker.click()),
        fridgeButton(day, slot, onSaved), picker),
      free);
  }

  const image = meal && mealPicture(meal.name);
  return h('article', { class: isOpen ? 'meal open' : 'meal' },
    h('div', { class: 'meal-row' },
      h('button', { type: 'button', class: 'meal-name with-picture', 'aria-label': `${slot.name}: ${meal?.name ?? 'אין ארוחה בתפריט'}. אפשרויות`, 'aria-expanded': String(isOpen), onClick: toggle },
        image && h('img', { class: 'meal-picture', src: image, alt: '' }),
        h('span', { class: 'grow' }, h('h3', {}, slot.name), h('span', {}, meal?.name ?? 'אין ארוחה בתפריט'),
          meal && h('small', {}, nutrition(meal)),
          cooking && h('small', {}, h('span', { class: 'tag' }, cooking)))),
      meal && h('span', { class: 'check-area' }, checkbox(`אכלתי: ${meal.name}`, ticked, toggleMenu))),
    isOpen && h('div', { class: 'actions' },
      action('לכתוב', `לכתוב מה אכלתי, ${slot.name}`, () => log()),
      action('לצלם', `לצלם מה אכלתי, ${slot.name}`, () => picker.click()), picker,
      !ticked && !isFree && [
        meal && swapButton(day.date, slot, meal, [], draw),
        fridgeButton(day, slot, onSaved),
        action('לא אכלתי', `לא אכלתי, ${slot.name}`, skip)]),
    (ticked || (isOpen && meal)) && h('div', { class: 'meal-links' },
      isOpen && meal && h('button', { type: 'button', class: 'btn text', 'aria-label': `הוראות הכנה: ${meal.name}`, onClick: () => openMeal(meal.id) }, 'הוראות הכנה'),
      ticked && h('span', {}, 'נאכל ב-', timeButton(day, tick, meal?.name ?? slot.name, change))),
    list,
    free);
}

const action = (text, label, onClick) => h('button', { type: 'button', class: 'action', 'aria-label': label, onClick }, text);

const fridgeButton = (day, slot, draw) =>
  action('מהמקרר', `מהמקרר, ${slot.name}`, () => openPortions(day.date, slot, draw));

// Meals beyond the four of the menu: each one has a row, and they count like any other food
function extraMeals(day, change, draw) {
  const log = (file = null) => openLog({ date: day.date, slot: EXTRA.id, file, onSaved: draw });
  const picker = h('input', {
    type: 'file', accept: 'image/*', hidden: true,
    onChange: () => { if (picker.files[0]) log(picker.files[0]); picker.value = ''; },
  });
  return [
    ...day.food_log.filter((entry) => entry.slot === EXTRA.id).sort(byTime).map((entry) => h('article', { class: 'meal' },
      h('div', { class: 'meal-row meal-title' }, h('h3', { class: 'grow' }, EXTRA.name), h('span', { class: 'flower' })),
      loggedEntry(day, entry, change, draw))),
    h('div', { class: 'meal-row add-meal' },
      h('button', { type: 'button', class: 'btn text grow', onClick: () => log() }, '+ הוספת ארוחה'),
      action('לצלם', 'לצלם ארוחה נוספת', () => picker.click()), picker,
      fridgeButton(day, EXTRA, draw)),
  ];
}

// The time a meal was marked. It can be changed to the time it was really eaten.
function timeButton(day, entry, name, change) {
  const text = timeText(entry.time);
  const edit = () => {
    const input = h('input', { type: 'time', required: true });
    input.value = text;
    const save = async (event) => {
      event.preventDefault();
      dialog.close();
      await change((next) => {
        const saved = next.food_log.find((item) => item.id === entry.id);
        if (saved) saved.time = timeOn(day.date, input.value);
      });
    };
    const dialog = openSheet('מתי אכלת?', h('form', { class: 'stack', onSubmit: save }, h('p', {}, name), field('שעה', input),
      h('div', { class: 'two' }, h('button', { type: 'submit', class: 'btn' }, 'שמירה'),
        h('button', { type: 'button', class: 'btn cancel', onClick: () => dialog.close() }, 'ביטול'))));
  };
  return h('button', { type: 'button', class: 'btn text', 'aria-label': `${name}, נאכל בשעה ${text}. שינוי השעה`, onClick: edit }, text);
}

function loggedEntry(day, entry, change, draw) {
  const sum = sumItems(entry.items);
  const names = entry.items.map((item) => item.name).join(', ');
  const remove = async () => {
    const saved = await change((next) => { next.food_log = next.food_log.filter((item) => item.id !== entry.id); });
    if (saved && entry.photo_path) removeFile(entry.photo_path);
    if (saved && entry.box) {
      try {
        await updateKitchen((kitchen) => returnPortion(kitchen, entry.box));
      } catch (error) {
        console.error(error);
        saveFailed('המנה במקרר');
      }
      await draw();
    }
  };
  const image = entry.slot !== DRINK.id && names && mealPicture(entry.items[0].name);
  return h('div', { class: 'logged' },
    image && h('img', { class: 'small-picture', src: image, alt: '' }),
    h('button', { type: 'button', class: 'meal-name', 'aria-label': `תיקון: ${names}`, onClick: () => openLog({ date: day.date, slot: entry.slot, entry, onSaved: draw }) },
      h('span', {}, names),
      h('small', {}, `${sum.calories} קלוריות · ${sum.protein} גרם חלבון · ${entry.place === 'out' ? 'בחוץ' : 'בבית'} `, entry.estimated && h('span', { class: 'tag' }, 'הערכה'))),
    timeButton(day, entry, names, change),
    iconButton('trash', `מחיקה: ${names}`, () => {
      const dialog = openSheet('למחוק את הרישום?', h('div', { class: 'stack' }, h('p', {}, names),
        entry.box && h('p', { class: 'small' }, 'המנה תחזור למקרר.'),
        h('div', { class: 'two' },
          h('button', { type: 'button', class: 'btn', onClick: () => { dialog.close(); remove(); } }, 'מחיקה'),
          h('button', { type: 'button', class: 'btn cancel', onClick: () => dialog.close() }, 'ביטול'))));
    }));
}

// One free meal on Saturday. It stays in the log and is not counted.
function freeMeal(day, slot, isFree, change) {
  const other = SLOTS.find((item) => item.id !== slot.id && day.food_log.some((entry) => entry.slot === item.id && entry.free_meal));
  const clear = (next) => {
    next.food_log = next.food_log.filter((entry) => !entry.free_meal || entry.items.length);
    for (const entry of next.food_log) entry.free_meal = false;
  };
  const mark = (next) => {
    clear(next);
    const mine = next.food_log.filter((entry) => entry.slot === slot.id && entry.source !== 'skipped');
    for (const entry of mine) entry.free_meal = true;
    if (!mine.length) {
      next.food_log.push({ id: crypto.randomUUID(), slot: slot.id, items: [], source: 'manual', place: 'home', estimated: false, free_meal: true, photo_path: null, time: new Date().toISOString() });
    }
  };
  const box = checkbox(`ארוחה חופשית, ${slot.name}`, isFree, () => {
    if (isFree) { change(clear); return; }
    if (!other) { change(mark); return; }
    box.checked = false;
    const dialog = openSheet('יש ארוחה חופשית אחת בשבת', h('div', { class: 'stack' },
      h('p', {}, `כבר סימנת את ${other.name}. להעביר את הסימון ל${slot.name}?`),
      h('div', { class: 'two' },
        h('button', { type: 'button', class: 'btn', onClick: () => { dialog.close(); change(mark); } }, 'להעביר'),
        h('button', { type: 'button', class: 'btn cancel', onClick: () => dialog.close() }, 'ביטול'))));
  });
  return h('label', { class: 'free' }, box, h('span', {}, 'ארוחה חופשית'), isFree && h('span', { class: 'tag' }, 'לא נספר'));
}

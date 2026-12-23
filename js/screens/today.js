import { EXTRA, SLOTS, addDays, addEntry, byTime, dayTotals, daysBetween, isForTomorrow, isReadyFrom, isReplaced, isSkipped, progress, sumItems, timeOn, timeText, today, weekday, weightProgress } from '../calc.js';
import { currentWeight, getDay, removeFile, state, updateDay, updateKitchen } from '../data.js';
import { checkbox, field, h, icon, iconButton, openSheet, progressBar, redraw, saveFailed } from '../ui.js';
import { returnPortion, urgentItems } from '../kitchen.js';
import { openPortions, untilText } from './kitchen.js';
import { drinksCard } from './drinks.js';
import { finishCard } from './finish.js';
import { openLog } from './log.js';
import { DOUBLE, READY, openMeal, swapButton } from './menu.js';
import { openSuggestions } from './suggest.js';
import { openSweet } from './sweet.js';
import { activitiesCard, makeupCard, workoutBody } from './workouts.js';

export async function renderToday() {
  const date = today();
  await getDay(date);
  const screen = h('div', { class: 'stack' });

  const draw = async () => {
    const [before, day, after] = await Promise.all([-1, 0, 1].map((away) => getDay(addDays(date, away))));
    const cooking = (slot) => (isReadyFrom(before, day, slot, state.meals, date) ? READY : isForTomorrow(day, after, slot, state.meals) ? DOUBLE : null);
    const suggest = () => openSuggestions({
      day, ready: SLOTS.map(({ id }) => id).filter((id) => cooking(id) === READY),
      left: Math.round(state.profile.calorie_target - dayTotals(day.food_log).calories), onSaved: draw,
    });
    redraw(screen,
      h('div', { class: 'title' }, h('img', { src: 'images/logo.png', width: '56', height: '56', alt: '' }), h('h1', {}, 'היום שלי')),
      goalRow(date),
      targets(day),
      h('button', { type: 'button', class: 'btn', onClick: suggest }, icon('menu'), 'מה כדאי לאכול עכשיו?'),
      eatFirst(),
      h('section', { class: 'stack small-gap', 'aria-label': 'ארוחות היום' }, SLOTS.map((slot) => mealCard(day, slot, cooking(slot.id), change, draw)), extraMeals(day, change, draw)),
      drinksCard(day, change, draw, (entry) => loggedEntry(day, entry, change, draw)),
      h('section', { class: 'card stack' }, workoutBody(day, change)),
      activitiesCard(day, change),
      makeupCard(day, change),
      h('button', { type: 'button', class: 'btn sweet', onClick: () => openSweet(date, draw) }, icon('sweet'), 'בא לי מתוק'),
      h('a', { class: 'card row-link', href: '#kitchen' }, icon('fridge'), h('h2', { class: 'h3' }, 'המטבח שלי'), icon('chevron')),
      finishCard(day, draw));
  };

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
  return h('a', { class: 'card eat-first', href: '#kitchen' },
    h('h2', { class: 'h3' }, 'לשים לב במקרר'),
    items.map((item) => h('p', {}, h('strong', {}, item.name), ` · ${untilText(item)}`)));
}

function goalRow(date) {
  const { profile } = state;
  const left = daysBetween(date, profile.target_date);
  const { total, lost, percent } = weightProgress(profile, currentWeight());
  const days = left > 1 ? `נשארו ${left} ימים` : left === 1 ? 'נשאר יום אחד' : left === 0 ? 'היום תאריך היעד' : 'תאריך היעד עבר';
  const weight = lost >= 0 ? `ירדתי ${lost} מתוך ${total} ק"ג` : `${-lost} ק"ג מעל המשקל ההתחלתי`;
  return h('section', { class: 'card goal', 'aria-label': 'היעד שלי' },
    h('div', { class: 'spread' }, h('strong', {}, days), h('span', {}, weight)),
    progressBar(percent, false, 'ההתקדמות ליעד המשקל'));
}

function targets(day) {
  const totals = dayTotals(day.food_log);
  const card = (name, eaten, target, unit) => {
    const state = progress(eaten, target);
    return h('section', { class: 'card target' },
      h('h2', { class: 'h3' }, name),
      h('p', { class: 'number' }, `${Math.round(eaten).toLocaleString('he-IL')} / ${target.toLocaleString('he-IL')}${unit}`),
      h('p', { class: state.over ? 'small over-text' : 'small' }, state.over ? `חריגה של ${-state.left}` : `נשארו ${state.left}`),
      progressBar(state.percent, state.over, name));
  };
  return h('div', { class: 'two', 'aria-live': 'polite' },
    card('קלוריות', totals.calories, state.profile.calorie_target, ''),
    proteinCard(card, totals.protein));
}

// Eating more protein than the target is fine, so it is not shown as going over
function proteinCard(card, eaten) {
  const target = state.profile.protein_target;
  if (eaten <= target) return card('חלבון', eaten, target, ' ג׳');
  return h('section', { class: 'card target' },
    h('h2', { class: 'h3' }, 'חלבון'),
    h('p', { class: 'number' }, `${Math.round(eaten)} / ${target} ג׳`),
    h('p', { class: 'small' }, '✓ הגעת ליעד'),
    progressBar(100, false, 'חלבון'));
}

// Before logging: the suggestion of the menu. After logging something else: only what was eaten.
function mealCard(day, slot, cooking, change, draw) {
  const meal = day.menu[slot.id];
  const entries = day.food_log.filter((entry) => entry.slot === slot.id);
  const own = entries.filter((entry) => entry.source !== 'menu' && entry.items.length);
  const tick = entries.find((entry) => entry.source === 'menu');
  const ticked = Boolean(tick);
  const replaced = isReplaced(day.food_log, slot.id);
  const isFree = entries.some((entry) => entry.free_meal);

  const toggleMenu = () => change((next) => {
    const index = next.food_log.findIndex((entry) => entry.slot === slot.id && entry.source === 'menu');
    if (index >= 0) next.food_log.splice(index, 1);
    else {
      next.food_log = addEntry(next.food_log, {
        id: crypto.randomUUID(), slot: slot.id, source: 'menu', place: 'home', estimated: true, photo_path: null, time: new Date().toISOString(),
        items: [{ name: meal.name, amount: 'מנה', calories: meal.calories, protein: meal.protein }],
      });
    }
  });

  const skip = () => change((next) => {
    next.food_log = addEntry(next.food_log, { id: crypto.randomUUID(), slot: slot.id, items: [], source: 'skipped', place: 'home', estimated: false, photo_path: null, time: new Date().toISOString() });
  });
  const unskip = () => change((next) => { next.food_log = next.food_log.filter((entry) => entry.slot !== slot.id || entry.source !== 'skipped'); });

  const log = (file = null) => openLog({ date: day.date, slot: slot.id, file, replaces: ticked && !replaced, onSaved: draw });
  const picker = h('input', {
    type: 'file', accept: 'image/*', hidden: true,
    onChange: () => { if (picker.files[0]) log(picker.files[0]); picker.value = ''; },
  });
  const list = own.sort(byTime).map((entry) => loggedEntry(day, entry, change, draw));
  const free = weekday(day.date) === 6 && freeMeal(day, slot, isFree, change);

  if (isSkipped(day.food_log, slot.id)) {
    return h('article', { class: 'card meal' },
      h('div', { class: 'spread meal-title' }, h('h3', {}, slot.name), h('span', {}, 'לא אכלתי')),
      list,
      h('button', { type: 'button', class: 'btn text', 'aria-label': `ביטול הדילוג, ${slot.name}`, onClick: unskip }, 'ביטול'));
  }

  if (replaced) {
    return h('article', { class: 'card meal' },
      h('div', { class: 'spread meal-title' }, h('h3', {}, slot.name), h('span', { class: 'done' }, '✓ בוצע')),
      list,
      h('div', { class: 'meal-row add-more' },
        h('button', { type: 'button', class: 'btn text', 'aria-label': `להוסיף עוד, ${slot.name}`, onClick: () => log() }, '+ להוסיף עוד'),
        fridgeButton(day, slot, draw),
        iconButton('camera', `לצלם עוד, ${slot.name}`, () => picker.click()), picker),
      free);
  }

  return h('article', { class: 'card meal' },
    h('div', { class: 'meal-row' },
      meal
        ? h('button', { type: 'button', class: 'meal-name', 'aria-label': `${slot.name}: ${meal.name}. הוראות הכנה`, onClick: () => openMeal(meal.id) },
          h('h3', {}, slot.name), h('span', {}, meal.name), h('small', {}, `${meal.calories} קלוריות · ${meal.protein} גרם חלבון`),
          cooking && h('small', {}, h('span', { class: 'tag' }, cooking)))
        : h('div', { class: 'meal-name' }, h('h3', {}, slot.name), h('span', {}, 'אין ארוחה בתפריט')),
      meal && h('span', { class: 'check-area' }, checkbox(`אכלתי: ${meal.name}`, ticked, toggleMenu)),
      iconButton('write', `לכתוב מה אכלתי, ${slot.name}`, () => log()),
      iconButton('camera', `לצלם מה אכלתי, ${slot.name}`, () => picker.click()),
      picker),
    ticked && h('div', { class: 'swap-row' }, timeButton(day, tick, meal?.name ?? slot.name, change)),
    !ticked && !isFree && h('div', { class: 'swap-row' },
      meal && swapButton(day.date, slot, meal, [], draw),
      h('button', { type: 'button', class: 'btn text', 'aria-label': `לא אכלתי, ${slot.name}`, onClick: skip }, 'לא אכלתי'),
      fridgeButton(day, slot, draw)),
    list,
    free);
}

const fridgeButton = (day, slot, draw) =>
  h('button', { type: 'button', class: 'btn text', 'aria-label': `מהמקרר, ${slot.name}`, onClick: () => openPortions(day.date, slot, draw) }, 'מהמקרר');

// Meals beyond the four of the menu: each one has a card, and they count like any other food
function extraMeals(day, change, draw) {
  const log = (file = null) => openLog({ date: day.date, slot: EXTRA.id, file, onSaved: draw });
  const picker = h('input', {
    type: 'file', accept: 'image/*', hidden: true,
    onChange: () => { if (picker.files[0]) log(picker.files[0]); picker.value = ''; },
  });
  return [
    ...day.food_log.filter((entry) => entry.slot === EXTRA.id).sort(byTime).map((entry) => h('article', { class: 'card meal' },
      h('div', { class: 'spread meal-title' }, h('h3', {}, EXTRA.name), h('span', { class: 'done' }, '✓ בוצע')),
      loggedEntry(day, entry, change, draw))),
    h('div', { class: 'card meal-row add-meal' },
      h('button', { type: 'button', class: 'btn text', onClick: () => log() }, '+ הוספת ארוחה'),
      fridgeButton(day, EXTRA, draw),
      iconButton('camera', 'לצלם ארוחה נוספת', () => picker.click()), picker),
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
  return h('div', { class: 'logged' },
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

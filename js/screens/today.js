import { DAY_NAMES, DRINK, EXTRA, SLOTS, addEntry, byTime, dayTotals, daysBetween, isReplaced, isSkipped, progress, shortDate, sumItems, timeOn, timeText, today, weekday, weightProgress, workoutDone } from '../calc.js';
import { currentWeight, getDay, removeFile, state, updateDay, updateKitchen } from '../data.js';
import { boxPicture, mealPicture } from '../food-pictures.js';
import { nutrition } from '../meal-view.js';
import { bar, checkbox, field, h, icon, iconButton, openSheet, redraw, ring, saveFailed, screenHead, sectionTitle } from '../ui.js';
import { returnPortion, urgentItems } from '../kitchen.js';
import { openPortions, untilText } from './kitchen.js';
import { drinksCard } from './drinks.js';
import { finishCard } from './finish.js';
import { openLog } from './log.js';
import { READY, cookingOn, openMeal, swapButton } from './menu.js';
import { ideasBand } from './suggest.js';
import { openSweet } from './sweet.js';
import { activitiesCard, makeupCard, workoutBody, workoutHead } from './workouts.js';

// Only one meal shows its details: the next one, or the one that was tapped. undefined: the next, null: none.
let opened;

export async function renderToday() {
  opened = undefined;
  const date = today();
  await getDay(date);
  const screen = h('div', { class: 'screen' });

  const draw = async () => {
    const { day, cooking } = await cookingOn(date);
    const ideas = await ideasBand({
      day, ready: SLOTS.map(({ id }) => id).filter((id) => cooking(id) === READY),
      left: Math.round(state.profile.calorie_target - dayTotals(day.food_log).calories), onSaved: mealSaved,
    });
    const shown = opened === undefined ? SLOTS.find(({ id }) => !day.food_log.some((entry) => entry.slot === id))?.id : opened;
    const open = SLOTS.find(({ id }) => id === shown);
    const toggle = (id) => { opened = id === shown ? null : id; draw(); };
    redraw(screen,
      screenHead('היום שלי'),
      numbers(day, date),
      h('section', { class: 'stack small-gap', 'aria-label': 'ארוחות היום' },
        sectionTitle('menu', 'הארוחות שלי', h('span', { class: 'small' }, `יום ${DAY_NAMES[weekday(date)]}, ${shortDate(date)}`)),
        h('div', { class: 'meal-cards' }, SLOTS.map((slot) => mealTile(day, slot, slot === open, () => toggle(slot.id)))),
        open && h('div', { class: 'card meals' }, mealDetails(day, open, { cooking: cooking(open.id), change, draw, onSaved: mealSaved })),
        h('div', { class: 'card meals' }, extraMeals(day, change, draw))),
      eatFirst(),
      ideas,
      workoutToday(day, change, draw),
      activitiesCard(day, change),
      makeupCard(day, change),
      drinksCard(day, change, draw, (entry) => loggedEntry(day, entry, change, draw)),
      h('div', { class: 'stack' },
        h('button', { type: 'button', class: 'btn second', onClick: () => openSweet(date, draw) }, 'בא לי מתוק'),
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
  return h('a', { class: 'card eat-first', href: '#kitchen' },
    h('h2', { class: 'h3' }, 'לשים לב במקרר'),
    items.map((item) => h('p', {}, h('img', { src: boxPicture(item), alt: '' }), h('span', {}, h('strong', {}, item.name), ` · ${untilText(item)}`))));
}

// Calories and protein, and under them the way to the goal. Eating more protein than the target is
// fine, so it is not shown as going over.
function numbers(day, date) {
  const totals = dayTotals(day.food_log);
  const { profile } = state;
  const { calorie_target: target, protein_target: proteinTarget } = profile;
  const { over, left } = progress(totals.calories, target);
  const count = Math.abs(left).toLocaleString('he-IL');
  const goal = target.toLocaleString('he-IL');
  const protein = Math.round(totals.protein);
  const daysLeft = daysBetween(date, profile.target_date);
  const { total, lost } = weightProgress(profile, currentWeight());
  const days = daysLeft > 1 ? `נשארו ${daysLeft} ימים` : daysLeft === 1 ? 'נשאר יום אחד' : daysLeft === 0 ? 'היום תאריך היעד' : 'תאריך היעד עבר';
  return h('section', { class: 'card numbers', 'aria-live': 'polite', 'aria-label': 'קלוריות וחלבון' },
    h('p', { class: 'sr-only' }, `${over ? 'חריגה של' : 'נשארו'} ${count} קלוריות מתוך ${goal}. ${protein} מתוך ${proteinTarget} גרם חלבון.`),
    h('div', { class: 'calories', 'aria-hidden': 'true' }, ring(totals.calories, target),
      h('p', {}, h('span', { class: 'big-number' }, icon('flame'), count), h('strong', {}, over ? 'קלוריות מעל' : 'קלוריות נותרו'), h('span', { class: 'small' }, `${over ? 'היעד' : 'מתוך'} ${goal}`))),
    h('div', { class: 'protein', 'aria-hidden': 'true' },
      h('strong', {}, icon('arm'), 'חלבון'), h('span', { class: 'middle-number' }, `${protein} ג׳${protein >= proteinTarget ? ' ✓' : ''}`), h('span', { class: 'small' }, `מתוך ${proteinTarget} ג׳`), bar(protein, proteinTarget)),
    h('p', { class: 'to-goal' }, h('span', {}, days), h('span', {}, lost >= 0 ? `ירדתי ${lost} מתוך ${total} ק"ג` : `${-lost} ק"ג מעל המשקל ההתחלתי`)));
}

// The four meals side by side. A tap opens the details under them.
function mealTile(day, slot, isOpen, toggle) {
  const meal = day.menu[slot.id];
  const entries = day.food_log.filter((entry) => entry.slot === slot.id);
  const replaced = isReplaced(day.food_log, slot.id);
  const skipped = isSkipped(day.food_log, slot.id);
  const eaten = entries.flatMap((entry) => (replaced && entry.source === 'menu' ? [] : entry.items));
  const shown = replaced && eaten.length ? { name: eaten[0].name, calories: sumItems(eaten).calories } : meal;
  const image = shown && !skipped && mealPicture(shown.name);
  const label = skipped ? `${slot.name}, לא אכלתי` : replaced ? `${slot.name}, בוצע` : `${slot.name}: ${meal?.name ?? 'אין ארוחה בתפריט'}`;
  return h('button', { type: 'button', class: 'meal-tile', 'aria-label': `${label}. אפשרויות`, 'aria-expanded': String(isOpen), onClick: toggle },
    image ? h('img', { src: image, alt: '' }) : icon('menu'),
    h('strong', {}, slot.name),
    h('span', { class: 'small' }, skipped ? 'לא אכלתי' : shown ? `${Math.round(shown.calories)} קל׳` : 'אין'),
    entries.length > 0 && !skipped && h('span', { class: 'flower' }));
}

// The workout of the day. The button opens it here, so it can be marked without leaving the day.
let isWorkoutOpen = false;
function workoutToday(day, change, draw) {
  const body = workoutBody(day, change);
  const toggle = () => { isWorkoutOpen = !isWorkoutOpen; draw(); };
  const button = body.length > 0 && h('button', { type: 'button', class: 'btn', 'aria-expanded': String(isWorkoutOpen), onClick: toggle },
    !isWorkoutOpen && icon('play'), isWorkoutOpen ? 'סגירת האימון' : workoutDone(day.workout) ? 'האימון בוצע ✓' : 'התחילי אימון');
  return h('section', { class: 'card workout-card' }, workoutHead(day, 'האימון של היום', button),
    body.length > 0 && isWorkoutOpen && h('div', { class: 'stack' }, body));
}

// Before logging: the suggestion of the menu. After logging something else: only what was eaten.
function mealDetails(day, slot, { cooking, change, draw, onSaved }) {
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
  const free = weekday(day.date) === 6 && freeMeal(day, slot, isFree, change);

  if (isSkipped(day.food_log, slot.id)) {
    return h('article', { class: 'meal' },
      h('div', { class: 'meal-row meal-title' }, h('h3', { class: 'grow' }, slot.name), h('span', {}, 'לא אכלתי'),
        h('button', { type: 'button', class: 'btn text', 'aria-label': `ביטול הדילוג, ${slot.name}`, onClick: unskip }, 'ביטול')),
      list);
  }

  if (replaced) {
    return h('article', { class: 'meal' },
      h('div', { class: 'meal-row meal-title' },
        h('h3', { class: 'grow' }, slot.name),
        h('span', { class: 'flower' })),
      list,
      h('div', { class: 'actions' },
        action('להוסיף עוד', `להוסיף עוד, ${slot.name}`, () => log()),
        action('לצלם', `לצלם עוד, ${slot.name}`, () => picker.click()),
        fridgeButton(day, slot, onSaved), picker),
      free);
  }

  return h('article', { class: 'meal' },
    h('div', { class: 'meal-row' },
      h('div', { class: 'meal-name' }, h('small', {}, slot.name), h('h3', {}, meal?.name ?? 'אין ארוחה בתפריט'),
        meal && h('small', {}, nutrition(meal)),
        cooking && h('small', {}, h('span', { class: 'tag' }, cooking))),
      meal && h('span', { class: 'check-area' }, checkbox(`אכלתי: ${meal.name}`, ticked, toggleMenu))),
    h('div', { class: 'actions' },
      action('לכתוב', `לכתוב מה אכלתי, ${slot.name}`, () => log()),
      action('לצלם', `לצלם מה אכלתי, ${slot.name}`, () => picker.click()), picker,
      !ticked && !isFree && [
        meal && swapButton(day.date, slot, meal, [], draw),
        fridgeButton(day, slot, onSaved),
        action('לא אכלתי', `לא אכלתי, ${slot.name}`, skip)]),
    (ticked || meal) && h('div', { class: 'meal-links' },
      meal && h('button', { type: 'button', class: 'btn text', 'aria-label': `הוראות הכנה: ${meal.name}`, onClick: () => openMeal(meal.id) }, 'הוראות הכנה'),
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

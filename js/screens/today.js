import { DAY_NAMES, DRINK, EXTRA, NIGHT, SLOTS, addDays, addEntry, boxesOfMeal, byTime, coffeeRoom, dayTotals, daysBetween, isLateNight, isReplaced, isSkipped, progress, shortDate, slotName, sumItems, timeOn, timeText, today, weekday, weightProgress } from '../calc.js';
import { endingNow, currentWeight, loadShop, removeFile, state, updateDay, updateKitchen } from '../data.js';
import { nextSlot } from '../day-plan.js';
import { eatenPicture } from '../food-pictures.js';
import { namesOf } from '../food-kinds.js';
import { nutrition } from '../meal-view.js';
import { forgetUnsaved, unsavedMeal } from '../unsaved.js';
import { bar, busy, checkbox, field, h, icon, iconButton, openLive, openSheet, redraw, ring, row, saveFailed, screenHead, toast } from '../ui.js';
import { returnPortion, urgentItems } from '../kitchen.js';
import { isUnsafe } from '../keeping.js';
import { hasBox, takeFrom } from '../from-fridge.js';
import { usesOfMeal } from '../stock.js';
import { eatDish, keepText, leftText, openPortions, untilText } from './kitchen.js';
import { drinksLine, drinksPanel } from './drinks.js';
import { finishCard } from './finish.js';
import { askWhatIsLeft, dishesToAsk, leftLine } from './left.js';
import { openLog, takeBoxes } from './log.js';
import { cookingOn, isReady, openMeal, optionName, optionPicture, planToday, swapButton } from './menu.js';
import { workoutLine } from './workouts.js';

// The whole day fits one screen of a phone. Everything else opens in a panel.
export async function renderToday() {
  const date = today();
  const screen = h('div', { class: 'screen today' });
  // Draws an open panel again, when there is one
  let refresh = () => {};

  const draw = async () => {
    const found = await cookingOn(date);
    const { day, cooking } = found;
    const [plan, shop] = await Promise.all([planToday(found), loadShop()]);
    const next = SLOTS.find(({ id }) => id === nextSlot(day));
    const context = { day, plan, cooking, shop, change, draw };
    redraw(screen,
      screenHead('היום שלי'),
      numbers(day, date),
      h('section', { class: 'meal-cards', 'aria-label': `הארוחות של יום ${DAY_NAMES[weekday(date)]}, ${shortDate(date)}` },
        SLOTS.map((slot) => mealTile(day, slot, plan[slot.id], () => open(slot.name, (now, close) => mealDetails(now, slot, close))))),
      unsavedCard(draw) ?? (next && plan[next.id] && nextMeal(context, next, () => open(next.name, (now, close) => mealDetails(now, next, close)))),
      h('section', { class: 'card lines' },
        drinksLine(day, change, () => open('שתייה', (now) => drinksPanel(now.day, change, draw, (entry) => loggedEntry(now, entry)))),
        workoutLine(day),
        moreMealsLine(day, () => open('עוד ארוחות', moreMeals)),
        fridgeLine(plan)),
      finishCard(day, draw));
    shown = context;
    refresh();
  };
  let shown;
  const open = (title, view) => { refresh = openLive(title, (close) => view(shown, close)); };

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
    h('div', { class: 'calories', 'aria-hidden': 'true' }, h('div', { class: 'ring-box' }, ring(totals.calories, target), icon('flame')),
      h('p', {}, h('span', { class: 'big-number' }, count), h('strong', {}, over ? 'קלוריות מעל' : 'קלוריות נותרו'), h('span', { class: 'small' }, `${over ? 'היעד' : 'מתוך'} ${goal}`))),
    h('div', { class: 'protein', 'aria-hidden': 'true' },
      h('strong', {}, icon('arm'), `חלבון ${protein} ג׳${protein >= proteinTarget ? ' ✓' : ''}`), h('span', { class: 'small' }, `מתוך ${proteinTarget} ג׳`), bar(protein, proteinTarget)),
    h('p', { class: 'to-goal' }, h('span', {}, days), h('span', {}, lost >= 0 ? `ירדתי ${lost} מתוך ${total} ק"ג` : `${-lost} ק"ג מעל המשקל ההתחלתי`)));
}

// ---- What the plan suggests for a meal ----

const caloriesOf = (option) => (option.type === 'none' ? 'לוותר' : `${option.isRough ? '~' : ''}${Math.round(option.calories)} קל׳`);

function reasonOf(option, cooking) {
  if (option.side) return `${option.meal ? 'הכול בבית. ' : ''}${option.side.item.name}: ${untilText(option.side.item)}`;
  if (option.type === 'fridge') return `מהמקרר, ${untilText(option.item)}`;
  if (option.forFresh) return `${option.forFresh.name}: ${option.forFresh.keep ? keepText(option.forFresh.keep) : untilText(option.forFresh)}`;
  if (option.toBuy?.length) return `חסר בבית: ${option.toBuy.join(', ')}`;
  if (option.missed?.length) return `הכול בבית. לתפריט חסר: ${option.missed.join(', ')}`;
  if (option.repeats) return `כבר אכלת ${option.repeats} היום`;
  if (option.instead) return option.instead;
  if (option.type === 'none') return 'נשארו מעט קלוריות להיום';
  if (option.type === 'meal') return 'הוחלף כדי להישאר ביעד';
  return cooking;
}

// Eats what is suggested. A meal that replaced the one of the menu enters the menu of the day, so the day stays true.
async function eatSuggested({ day, shop, change, draw }, slot, option) {
  if (option.side) return eatWithSide({ shop, change, draw }, slot, option);
  if (option.type === 'fridge') {
    const done = await eatDish(day.date, slot.id, option.item, { onAnswered: draw });
    await draw();
    return done;
  }
  if (option.meal?.isPlate) return saveFoods({ change, draw }, slot, [plateFood(shop, option.meal, option)]);
  const meal = option.meal ?? option;
  const whole = state.meals.find(({ id }) => id === meal.id);
  if (boxesOfMeal(whole).length) return eatFromFridge({ day, change, draw }, slot, whole);
  return change((next) => {
    if (option.meal) next.menu[slot.id] = { id: meal.id, name: meal.name, calories: meal.calories, protein: meal.protein, chosen: true };
    next.food_log = addEntry(next.food_log, {
      id: crypto.randomUUID(), slot: slot.id, source: 'menu', place: 'home', estimated: true, photo_path: null, time: new Date().toISOString(),
      items: [{ name: meal.name, amount: 'מנה', calories: meal.calories, protein: meal.protein }],
    });
  });
}

// A meal of dishes from the fridge is saved as foods, so each one can be corrected and leaves the fridge
async function eatFromFridge(context, slot, meal) {
  const items = meal.ingredients.map(({ item: name, amount, unit, calories, protein, box: id }) => {
    const box = id && state.profile.kitchen.items.find((other) => other.id === id);
    return { name, amount: `${amount} ${unit}`, calories, protein, ...(box && { box: takeFrom(box) }) };
  });
  return saveFoods(context, slot, items);
}

// A plate is not in the meal bank, so what went into it is written on the food
const plateFood = (shop, { name, ingredients }, { calories, protein }) => ({ name, amount: 'מנה', calories, protein, uses: usesOfMeal(shop, { ingredients }) });

// A meal, or a dish from the fridge, with a light dish from the fridge next to it
function eatWithSide(context, slot, { item, meal, side, calories, protein }) {
  const own = { calories: calories - side.calories, protein: protein - side.protein };
  return saveFoods(context, slot, [
    meal?.isPlate ? plateFood(context.shop, meal, own) : { name: (item ?? meal).name, amount: 'מנה', ...own, ...(item && { box: takeFrom(item) }) },
    { name: side.item.name, amount: 'מנה', calories: side.calories, protein: side.protein, box: takeFrom(side.item) },
  ]);
}

async function saveFoods({ change, draw }, slot, items) {
  const entry = { id: crypto.randomUUID(), slot: slot.id, source: 'text', items, place: 'home', estimated: true, free_meal: false, photo_path: null, time: new Date().toISOString() };
  if (!await change((next) => { next.food_log = addEntry(next.food_log, entry); })) return false;
  await takeBoxes([], items);
  await draw();
  await askWhatIsLeft(items.map(({ box }) => box?.id), draw);
  return true;
}

// One tap goes back to the meal of the menu, and it stays
const backButton = ({ day, change }, slot, option) => option.type !== 'menu' && h('button', {
  type: 'button', class: 'btn text back-to-menu', onClick: () => change((next) => { next.menu[slot.id].chosen = true; }),
}, `חזרה לתפריט: ${day.menu[slot.id].name}`);

// The next meal, ready for one tap
function nextMeal(context, slot, open) {
  const option = context.plan[slot.id];
  const image = optionPicture(option);
  const reason = reasonOf(option, context.cooking(slot.id));
  const button = option.type !== 'none' && h('button', { type: 'button', class: 'btn', 'aria-label': `אכלתי: ${optionName(option)}`, onClick: () => busy(button, () => eatSuggested(context, slot, option)) }, 'אכלתי');
  return h('section', { class: 'card next-meal' },
    h('button', { type: 'button', class: 'next-main', 'aria-label': `הארוחה הבאה, ${slot.name}: ${optionName(option)}. אפשרויות`, onClick: open },
      image && h('img', { src: image, alt: '' }),
      h('span', { class: 'grow' }, h('small', {}, `הבא בתור: ${slot.name}`), h('strong', {}, optionName(option)),
        h('small', {}, [option.type !== 'none' && `${option.isRough ? 'בערך ' : ''}${option.calories} קל׳`, reason].filter(Boolean).join(' · ')))),
    button, backButton(context, slot, option));
}

// A meal that was written and never saved comes before everything else
function unsavedCard(draw) {
  const meal = unsavedMeal();
  if (!meal) return null;
  const names = meal.items?.map(({ name }) => name).filter(Boolean).join(', ') || meal.text || 'צילום של ארוחה';
  const calories = meal.items && Math.round(sumItems(meal.items).calories);
  const remove = () => { if (meal.photoPath) removeFile(meal.photoPath); forgetUnsaved(); draw(); };
  return h('section', { class: 'card next-meal unsaved' },
    h('div', { class: 'next-main' }, h('span', { class: 'grow' }, h('small', {}, `עוד לא נשמר: ${slotName(meal.slot)}`), h('strong', {}, names), calories > 0 && h('small', {}, `${calories} קל׳`))),
    h('button', { type: 'button', class: 'btn', onClick: () => openLog({ date: meal.date, slot: meal.slot, unsaved: meal, onSaved: draw }) }, 'להמשיך'),
    h('button', { type: 'button', class: 'btn text back-to-menu', onClick: remove }, 'למחוק'));
}

// The four meals side by side. A tap opens the details.
function mealTile(day, slot, option, open) {
  const entries = day.food_log.filter((entry) => entry.slot === slot.id);
  const skipped = isSkipped(day.food_log, slot.id);
  const real = isReplaced(day.food_log, slot.id) ? entries.filter(({ source }) => source !== 'menu') : entries;
  const eaten = real.flatMap(({ items }) => items);
  const isDone = entries.some((entry) => entry.source !== 'sweet');
  const image = skipped ? null : isDone ? eatenPicture(namesOf(real)) : option && optionPicture(option);
  const amount = skipped ? 'לא אכלתי' : isDone ? `${Math.round(sumItems(eaten).calories)} קל׳` : option ? caloriesOf(option) : 'אין';
  const label = skipped ? `${slot.name}, לא אכלתי` : isDone ? `${slot.name}, בוצע` : `${slot.name}: ${option ? optionName(option) : 'אין ארוחה בתפריט'}`;
  return h('button', { type: 'button', class: 'meal-tile', 'aria-label': `${label}. אפשרויות`, onClick: open },
    image ? h('img', { src: image, alt: '' }) : icon('menu'),
    h('strong', {}, slot.name), h('span', { class: 'small' }, amount),
    isDone && !skipped && h('span', { class: 'flower' }));
}

// ---- The panel of one meal ----

const action = (text, label, onClick) => h('button', { type: 'button', class: 'action', 'aria-label': label, onClick }, text);

// Before logging: what is suggested. After it: only what was eaten.
function mealDetails(context, slot, close) {
  const { day, plan, cooking, change, draw } = context;
  const option = plan[slot.id];
  const entries = day.food_log.filter((entry) => entry.slot === slot.id);
  const own = entries.filter((entry) => entry.source !== 'menu' && entry.items.length).sort(byTime);
  const tick = entries.find((entry) => entry.source === 'menu');
  const replaced = isReplaced(day.food_log, slot.id);
  const isFree = entries.some((entry) => entry.free_meal);
  const list = own.map((entry) => loggedEntry(context, entry));
  const free = weekday(day.date) === 6 && freeMeal(day, slot, isFree, change);

  const log = (file = null) => openLog({ date: day.date, slot: slot.id, file, replaces: Boolean(tick) && !replaced, inPanel: true, onSaved: draw });
  const picker = h('input', {
    type: 'file', accept: 'image/*', hidden: true,
    onChange: () => { if (picker.files[0]) log(picker.files[0]); picker.value = ''; },
  });
  const addButtons = (more) => h('div', { class: 'actions' },
    action(more ? 'להוסיף עוד' : 'לכתוב', more ? `להוסיף עוד, ${slot.name}` : `לכתוב מה אכלתי, ${slot.name}`, () => log()),
    action('לצלם', `לצלם מה אכלתי, ${slot.name}`, () => picker.click()), picker,
    action('מהמקרר', `מהמקרר, ${slot.name}`, () => openPortions(day.date, slot, draw, { inPanel: true })));

  if (isSkipped(day.food_log, slot.id)) {
    return [h('p', {}, 'לא אכלתי'), h('button', { type: 'button', class: 'btn second', 'aria-label': `ביטול הדילוג, ${slot.name}`, onClick: () => change((next) => { next.food_log = next.food_log.filter((entry) => entry.slot !== slot.id || entry.source !== 'skipped'); }) }, 'ביטול'), list];
  }
  if (replaced) return [h('div', {}, list), addButtons(true), free];

  if (tick) {
    const { name } = tick.items[0] ?? slot;
    const { id } = day.menu[slot.id] ?? {};
    return [
      h('div', { class: 'meal-row' },
        h('div', { class: 'meal-name' }, h('h3', {}, name), h('small', {}, nutrition(sumItems(tick.items))), h('small', {}, 'נאכל ב-', timeButton(day, tick, name, change))),
        h('span', { class: 'check-area' }, checkbox(`אכלתי: ${name}`, true, () => change((next) => { next.food_log = next.food_log.filter((entry) => entry.id !== tick.id); })))),
      list, addButtons(true), id && recipeButton(id, name), free];
  }

  const image = option && optionPicture(option);
  const id = option && option.type !== 'fridge' && (option.meal?.isPlate ? option.meal : (option.meal ?? option).id);
  const eat = option && option.type !== 'none' && h('button', { type: 'button', class: 'btn', onClick: () => busy(eat, async () => { if (await eatSuggested(context, slot, option)) close(); }) }, 'אכלתי');
  return [
    option ? h('div', { class: 'meal-row' }, image && h('img', { class: 'meal-picture', src: image, alt: '' }),
      h('div', { class: 'meal-name' }, h('h3', {}, optionName(option)),
        option.type !== 'none' && h('small', {}, `${option.isRough ? 'בערך ' : ''}${nutrition(option)}`),
        h('small', {}, option.item && !option.side ? leftText(option.item) : reasonOf(option, cooking(slot.id)))))
      : h('p', {}, 'אין ארוחה בתפריט'),
    list, eat, option && backButton(context, slot, option),
    addButtons(false),
    h('div', { class: 'actions' },
      day.menu[slot.id] && swapButton(day.date, slot, day.menu[slot.id], [], draw, ideasFor(context)),
      action('לא אכלתי', `לא אכלתי, ${slot.name}`, async () => {
        if (await change((next) => {
          next.food_log = addEntry(next.food_log, { id: crypto.randomUUID(), slot: slot.id, items: [], source: 'skipped', place: 'home', estimated: false, photo_path: null, time: new Date().toISOString() });
        })) close();
      })),
    id && recipeButton(id, optionName(option)), free];
}

const recipeButton = (id, name) => h('button', { type: 'button', class: 'btn text', 'aria-label': `הוראות הכנה: ${name}`, onClick: () => openMeal(id) }, 'הוראות הכנה');

// More ideas, for when none of the similar meals fits
const ideasFor = ({ day, cooking, draw }) => ({
  day, ready: isReady(cooking),
  left: Math.round(state.profile.calorie_target - dayTotals(day.food_log).calories), coffee: coffeeRoom(state.profile.drinks, day.food_log), onSaved: draw,
});

// ---- The short lines ----

const isMore = (entry) => entry.slot === EXTRA.id || entry.slot === NIGHT.id;

// Meals beyond the four of the menu. They are added with the button in the bar.
function moreMealsLine(day, open) {
  const entries = day.food_log.filter(isMore);
  if (!entries.length) return null;
  const note = `${entries.flatMap((entry) => entry.items).map((item) => item.name).join(', ')} · ${Math.round(sumItems(entries.flatMap((entry) => entry.items)).calories)} קל׳`;
  return row({ lead: icon('menu'), name: 'עוד ארוחות', note, onClick: open }, icon('chevron'));
}

function moreMeals(context) {
  const { day } = context;
  const entries = day.food_log.filter(isMore).sort(byTime);
  return entries.length ? [EXTRA, NIGHT].map((slot) => ({ slot, list: entries.filter((entry) => entry.slot === slot.id) })).filter(({ list }) => list.length)
    .map(({ slot, list }) => h('section', {}, h('h3', {}, slot.name), list.map((entry) => loggedEntry(context, entry)))) : null;
}

// Food in the fridge that is close to its limit or past it, and is not suggested for a meal
function fridgeLine(plan) {
  const suggested = new Set(Object.values(plan).flatMap((option) => [option.item?.id, option.side?.item.id]));
  const used = new Set(Object.values(plan).map((option) => option.forFresh?.name));
  // Vegetables that passed their estimate can be seen in the kitchen. Here is only what ends today, or is not safe.
  const groceries = endingNow().filter((grocery) => !used.has(grocery.name) && (isUnsafe(grocery) || (grocery.keep.state === 'soon' && grocery.keep.hours <= 24)));
  const items = [...urgentItems(state.profile.kitchen.items).filter(({ id }) => !suggested.has(id)), ...groceries];
  if (!items.length) return null;
  return row({ lead: icon('fridge'), name: 'לשים לב במקרר', note: items.length === 1 ? `${items[0].name}, ${items[0].keep ? keepText(items[0].keep) : untilText(items[0])}` : items.map(({ name }) => name).join(', '), href: '#kitchen' }, icon('chevron'));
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
        if (saved) saved.time = timeOn(entry.slot === NIGHT.id && isLateNight(input.value) ? addDays(day.date, 1) : day.date, input.value);
      });
    };
    const dialog = openSheet('מתי אכלת?', h('form', { class: 'stack', onSubmit: save }, h('p', {}, name), field('שעה', input),
      h('div', { class: 'two' }, h('button', { type: 'submit', class: 'btn' }, 'שמירה'),
        h('button', { type: 'button', class: 'btn cancel', onClick: () => dialog.close() }, 'ביטול'))));
  };
  return h('button', { type: 'button', class: 'btn text', 'aria-label': `${name}, נאכל בשעה ${text}. שינוי השעה`, onClick: edit }, text);
}

function loggedEntry({ day, shop, change, draw }, entry) {
  const sum = sumItems(entry.items);
  const names = entry.items.map((item) => item.name).join(', ');
  const remove = async () => {
    const saved = await change((next) => { next.food_log = next.food_log.filter((item) => item.id !== entry.id); });
    if (saved && entry.photo_path) removeFile(entry.photo_path);
    if (saved && hasBox(entry.items)) { await takeBoxes(entry.items, []); await draw(); }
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
  // One tap when the food was not from the fridge after all
  const boxNames = [...new Set(entry.items.filter(({ box }) => box).map(({ box }) => box.name))].join(', ');
  const unlink = async () => {
    const bare = entry.items.map(({ box, ...item }) => item);
    if (!await change((next) => { next.food_log.find((item) => item.id === entry.id).items = bare; })) return;
    await takeBoxes(entry.items, bare);
    toast(`חזר למקרר: ${boxNames}`);
    await draw();
  };
  const image = entry.slot !== DRINK.id && names && eatenPicture(namesOf([entry]));
  return h('div', { class: 'logged' },
    image && h('img', { class: 'small-picture', src: image, alt: '' }),
    h('button', { type: 'button', class: 'meal-name', 'aria-label': `תיקון: ${names}`, onClick: () => openLog({ date: day.date, slot: entry.slot, entry, inPanel: true, onSaved: draw }) },
      h('span', {}, names),
      h('small', {}, `${sum.calories} קלוריות · ${sum.protein} גרם חלבון · ${entry.place === 'out' ? 'בחוץ' : 'בבית'} `, entry.estimated && h('span', { class: 'tag' }, 'הערכה'))),
    hasBox(entry.items) && h('button', { type: 'button', class: 'btn text from-fridge', 'aria-label': `ירד מהמקרר: ${boxNames}. לחזור בי`, onClick: unlink }, `ירד מהמקרר: ${boxNames} ✕`),
    dishesToAsk(shop, entry).map((item) => leftLine(item, draw)),
    timeButton(day, entry, names, change),
    iconButton('trash', `מחיקה: ${names}`, () => {
      const dialog = openSheet('למחוק את הרישום?', h('div', { class: 'stack' }, h('p', {}, names),
        (entry.box || hasBox(entry.items)) && h('p', { class: 'small' }, 'מה שנאכל מהמקרר יחזור אליו.'),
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

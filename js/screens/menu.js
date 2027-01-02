import { DAY_NAMES, DRINK, SLOTS, addDays, coffeeReserve, dayTotals, eatenEntries, findReplacements, isForTomorrow, isReadyFrom, isSkipped, planDays, shortDate, sumItems, today, weekStart, weekday } from '../calc.js';
import { addMeal, getDay, readyKitchen, setMeal, state, stockNow } from '../data.js';
import { homeCheck, toBuyOf } from '../at-home.js';
import { freshness } from '../kitchen.js';
import { askAi } from '../ai.js';
import { planDay } from '../day-plan.js';
import { boxPicture, eatenPicture, mealPicture } from '../food-pictures.js';
import { nutrition, recipe } from '../meal-view.js';
import { busy, field, h, icon, iconButton, openFrom, openLive, openSheet, redraw, row, saveFailed, screenHead, toast } from '../ui.js';
import { foodTabs } from './food-tabs.js';
import { openDay } from './history.js';
import { openMealBank } from './meal-bank.js';
import { openSuggestions } from './suggest.js';
import { keepDraft } from '../update.js';

// Meals that are cooked once for two days
export const READY = 'כבר מוכן מאתמול';
export const DOUBLE = 'לבשל כפול, גם למחר';

let shownWeek = null;
let filters = [];
let filterList = null;
// What was typed stays when the screen is drawn again
const home = { text: '', slot: 'lunch' };
keepDraft(() => Boolean(home.text.trim()));

// What each meal of a day has to do with the day before it and the day after it
export async function cookingOn(date) {
  const [before, day, after] = await Promise.all([-1, 0, 1].map((away) => getDay(addDays(date, away))));
  const cooking = (slot) => (isReadyFrom(before, day, slot, state.meals, today()) ? READY : isForTomorrow(day, after, slot, state.meals) ? DOUBLE : null);
  return { day, cooking };
}

// What is left to eat today, with food from the fridge first. Also used in "My day".
export const isReady = (cooking) => SLOTS.map(({ id }) => id).filter((id) => cooking(id) === READY);
export const planToday = async ({ day, cooking }) => planDay({
  day, shop: await readyKitchen({ fresh: false }), meals: state.meals, kitchen: state.profile.kitchen, history: state.history,
  target: state.profile.calorie_target, coffee: state.profile.drinks, ready: isReady(cooking),
});
const mainName = (option) => (option.item ?? option.meal ?? option).name;
export const optionName = (option) => (option.type === 'none' ? 'אפשר לוותר היום' : [mainName(option), option.side?.item.name].filter(Boolean).join(' + '));
export const optionPicture = (option) => (option.type === 'none' ? null : option.item ? boxPicture(option.item) : mealPicture(mainName(option)));

// A week in one screen, one short row for each day: what was really eaten on the days that passed, and the
// menu of the days that are ahead. A tap opens the day.
export async function renderMenu() {
  const now = today();
  const { start_date: planStart } = state.profile;
  const first = weekStart(planStart && planStart < now ? planStart : now);
  const last = addDays(weekStart(now), 7);
  if (!shownWeek || shownWeek < first || shownWeek > last) shownWeek = weekStart(now);
  filterList ??= await fetch('data/filters.json').then((response) => response.json());
  const screen = h('div', { class: 'screen compact' });
  // Draws an open day again, when there is one
  let refresh = () => {};

  const draw = async () => {
    const start = shownWeek;
    const days = await Promise.all(planDays(start, planStart).map((date) => getDay(date)));
    const plan = days.some(({ date }) => date === now) ? await planToday(await cookingOn(now)) : {};
    if (start !== shownWeek) return;
    const go = (away) => { shownWeek = addDays(start, away); draw(); };
    redraw(screen,
      screenHead('תפריט'), foodTabs('menu'),
      h('div', { class: 'week-nav' },
        iconButton('chevron', 'השבוע הקודם', () => go(-7), { disabled: start <= first, class: 'icon-btn flip' }),
        h('h2', {}, icon('calendar'), `${shortDate(days[0].date)} עד ${shortDate(days.at(-1).date)}`),
        iconButton('chevron', 'השבוע הבא', () => go(7), { disabled: start >= last })),
      h('section', { class: 'card lines day-lines' }, days.map((day) => dayRow(day, now, day.date === now ? plan : {}, () => {
        if (day.date < now) openDay(day.date);
        else openComing(day.date);
      }))),
      h('button', { type: 'button', class: 'btn second', onClick: () => openHome(draw) }, 'מה אפשר להכין ממה שיש בבית?'),
      h('button', { type: 'button', class: 'btn second', onClick: () => openMealBank(draw) }, 'הארוחות והתפריט שלי'));
    await refresh();
  };

  const openComing = async (date) => {
    const load = async () => {
      const found = await cookingOn(date);
      return { ...found, plan: date === now ? await planToday(found) : {} };
    };
    let shown = await load();
    const redrawPanel = openLive(`יום ${DAY_NAMES[weekday(date)]}, ${shortDate(date)}`, () => coming(shown, draw));
    refresh = async () => {
      shown = await load();
      redrawPanel();
    };
  };

  await draw();
  return screen;
}

// What counts for the picture and the name of a day: the food with the most calories first
const dishesOf = (entries) => entries.map(({ dish }) => dish).filter(Boolean);
const mainFirst = (items) => items.filter((item) => item.calories > 0).sort((a, b) => b.calories - a.calories);
const eatenItems = (day) => eatenEntries(day.food_log).filter((entry) => entry.slot !== DRINK.id).flatMap((entry) => entry.items);
const isEaten = (day, slot) => day.food_log.some((entry) => entry.slot === slot && entry.source !== 'sweet');

// plan: what is suggested for the rest of today
function dayRow(day, now, plan, open) {
  const isPast = day.date < now;
  const eaten = mainFirst(eatenItems(day));
  const totals = dayTotals(day.food_log);
  const left = SLOTS.filter(({ id }) => day.menu[id] && !isEaten(day, id));
  const planned = left.map(({ id }) => plan[id] ?? { type: 'menu', ...day.menu[id] });
  // The main meal stands for a day that is ahead
  const main = planned[left.findIndex(({ id }) => id === 'lunch')] ?? planned[0];
  const isLogged = eaten.length > 0;
  let name = main ? optionName(main) : 'אין תפריט ליום הזה';
  let note = main && `${Math.round(sumItems(planned).calories).toLocaleString('he-IL')} קל׳ בתפריט${coffeeReserve(state.profile.drinks) ? ' + קפה' : ''}`;
  if (isPast || isLogged) name = isLogged ? eaten.map((item) => item.name).join(', ') : 'לא נרשם אוכל';
  if (isPast) note = isLogged && `אכלתי ${Math.round(totals.calories).toLocaleString('he-IL')} קל׳ · ${Math.round(totals.protein)} ג׳ חלבון`;
  else if (isLogged) note = `אכלתי ${Math.round(totals.calories).toLocaleString('he-IL')} קל׳${left.length ? ` · נשאר: ${left.map((slot) => slot.name).join(', ')}` : ''}`;
  const image = isLogged ? eatenPicture([...dishesOf(day.food_log), ...eaten.map(({ name }) => name)]) : !isPast && main && optionPicture(main);
  const title = `יום ${DAY_NAMES[weekday(day.date)]}`;
  return h('button', { type: 'button', class: day.date === now ? 'day-row now' : 'day-row', 'aria-label': `${title}, ${shortDate(day.date)}. ${name}`, onClick: open },
    h('span', { class: 'day-name' }, h('strong', {}, DAY_NAMES[weekday(day.date)]), h('small', {}, day.date === now ? 'היום' : shortDate(day.date))),
    h('span', { class: 'grow' }, h('span', { class: 'row-name' }, name), note && h('small', {}, note)),
    image && h('img', { src: image, alt: '' }), icon('chevron'));
}

// A day that is ahead, and what is left of today
const coming = ({ day, cooking, plan }, draw) => [
  h('div', {}, SLOTS.filter(({ id }) => day.menu[id] || isEaten(day, id)).map((slot) => mealCard(day, slot, plan[slot.id], cooking(slot.id), draw))),
  h('details', {}, h('summary', { class: 'small' }, filters.length ? `מסננים להחלפה: ${filters.length}` : 'מסננים להחלפה'), filterPills(draw)),
];

const pill = (name, pressed, onClick) =>
  h('button', { type: 'button', class: 'pill', 'aria-label': name, 'aria-pressed': String(pressed), onClick }, pressed ? `✓ ${name}` : name);

// Two opposite filters cannot be chosen together
function filterPills(draw) {
  const toggle = ({ tag, opposite }) => {
    filters = filters.includes(tag) ? filters.filter((item) => item !== tag) : [...filters.filter((item) => item !== opposite), tag];
    draw();
  };
  return h('div', { class: 'pills', role: 'group', 'aria-label': 'מה מתאים לי כשאני מחליפה ארוחה' },
    filterList.map((filter) => pill(filter.name, filters.includes(filter.tag), () => toggle(filter))));
}

function mealCard(day, slot, option, cooking, draw) {
  if (isEaten(day, slot.id)) {
    const entries = eatenEntries(day.food_log).filter((entry) => entry.slot === slot.id);
    const items = entries.flatMap((entry) => entry.items);
    const image = eatenPicture([...dishesOf(entries), ...mainFirst(items).map(({ name }) => name)]);
    return row({
      lead: image && h('img', { src: image, alt: '' }), name: `${slot.name}: ${isSkipped(day.food_log, slot.id) ? 'לא אכלתי' : items.map((item) => item.name).join(', ')}`,
      note: items.length > 0 && nutrition(sumItems(items)),
    }, h('span', { class: 'done small' }, '✓ נרשם'));
  }
  const meal = day.menu[slot.id];
  const swap = swapButton(day.date, slot, meal, filters, draw);
  if (option && option.type !== 'menu') {
    const image = optionPicture(option);
    return row({
      lead: image && h('img', { src: image, alt: '' }), name: optionName(option),
      note: [slot.name, option.type !== 'none' && `${option.isRough ? 'בערך ' : ''}${option.calories} קלוריות`, (option.item && 'מהמקרר') || (option.side && `${option.side.item.name} מהמקרר`), `בתפריט: ${meal.name}`].filter(Boolean).join(' · '),
    }, swap);
  }
  const image = mealPicture(meal.name);
  return row({
    lead: image && h('img', { src: image, alt: '' }), name: meal.name, note: [slot.name, nutrition(meal), cooking].filter(Boolean).join(' · '),
    label: `${slot.name}: ${meal.name}. הוראות הכנה`, onClick: () => openMeal(meal.id),
  }, swap);
}

// Also used in "My day", without the filters, because they are not shown there.
// ideas: what openSuggestions needs, and then it is offered at the end of the list
// suits: leaves out meals that do not fit for another reason
export function swapButton(date, slot, meal, chosenFilters, draw, ideas = null, suits = () => true) {
  const button = h('button', { type: 'button', class: 'action', 'aria-label': `להחליף, ${slot.name}`, onClick: () => busy(button, async () => {
    try {
      const week = Array.from({ length: 7 }, (_, index) => addDays(weekStart(date), index));
      const menus = await Promise.all(week.map((other) => getDay(other)));
      const find = (range) => findReplacements(state.meals, meal, slot.id, chosenFilters, menus.map(({ menu }) => menu[slot.id]?.id), range).filter(suits);
      const all = find(Infinity);
      const similar = find();
      const options = similar.length ? similar : all;
      const lacks = date === today() ? await lacksToday(all, slot.id) : null;
      if (lacks) for (const list of [options, all]) list.sort((a, b) => Boolean(lacks.get(a.id).length) - Boolean(lacks.get(b.id).length));
      if (options.length || ideas) chooseMeal(date, slot, options, draw, ideas, lacks, all);
      else toast(chosenFilters.length ? 'אין ארוחה דומה שמתאימה למסננים. אפשר לבטל מסנן ולנסות שוב.' : 'אין כרגע ארוחה אחרת. אפשר להוסיף ב"הארוחות והתפריט שלי".', true);
    } catch (error) {
      console.error(error);
      toast('לא הצלחתי לטעון את הארוחות. בדקי את החיבור לאינטרנט ונסי שוב.', true);
    }
  }) }, 'להחליף');
  return button;
}

// What has to be bought for each meal, for today
async function lacksToday(options, slot) {
  const shop = await readyKitchen({ fresh: false });
  const { missing } = homeCheck({ shop, kitchen: state.profile.kitchen, stock: stockNow(), date: today() });
  return new Map(options.map((meal) => [meal.id, toBuyOf(missing(meal, slot))]));
}
const lacksText = (names) => (names.length ? `חסר בבית: ${names.join(', ')}` : 'הכול בבית');

// lacks: from lacksToday, or null for another day
// all: also meals with other calories, offered at the end of the list
function chooseMeal(date, slot, options, draw, ideas, lacks = null, all = options) {
  const choose = async (meal) => {
    try {
      await setMeal(date, slot.id, meal);
      dialog.close();
      toast(`הוחלף ל${meal.name}`);
    } catch (error) {
      console.error(error);
      saveFailed();
    }
    await draw();
  };
  const more = ideas && h('button', { type: 'button', class: 'btn second', onClick: () => { dialog.close(); openFrom(() => chooseMeal(date, slot, options, draw, ideas, lacks, all), () => openSuggestions(ideas)); } }, 'רעיונות נוספים, גם ממה שיש בבית');
  const everything = all.length > options.length && h('button', { type: 'button', class: 'btn text', onClick: () => { dialog.close(); openFrom(() => chooseMeal(date, slot, options, draw, ideas, lacks, all), () => chooseMeal(date, slot, all, draw, null, lacks)); } }, 'כל הארוחות, גם בקלוריות אחרות');
  const dialog = openSheet(`מה במקום? (${slot.name})`, h('div', { class: 'stack' }, more, h('ul', { class: 'rows' }, options.map((meal) => {
    const button = h('button', { type: 'button', class: 'meal-name', onClick: () => busy(button, () => choose(meal)) },
      h('span', { class: 'strong' }, meal.name), h('small', {}, nutrition(meal)), lacks && h('small', {}, lacksText(lacks.get(meal.id))));
    return h('li', {}, button);
  })), everything));
}

// meal: the id of a meal of the bank, or a whole meal that is not in it
export function openMeal(wanted) {
  const meal = wanted.ingredients ? wanted : state.meals.find((item) => item.id === wanted);
  if (meal) openSheet(meal.name, h('div', { class: 'stack' }, recipe(meal)));
}

// ---- What do I have at home ----

function openHome(draw) {
  const date = today();
  const input = h('textarea', { rows: '2', maxlength: '600', required: true, placeholder: 'למשל: ביצים, קישוא, אורז, טונה' });
  input.value = home.text;
  input.addEventListener('input', () => { home.text = input.value; });
  const { kitchen } = state.profile;
  const inKitchen = [...kitchen.items.filter((item) => freshness(item) !== 'over'), ...stockNow()].map((item) => item.name);
  const fill = () => {
    const typed = input.value.trim();
    input.value = [typed, ...inKitchen.filter((name) => !typed.includes(name))].filter(Boolean).join(', ').slice(0, 600);
    home.text = input.value;
  };
  const slots = h('div', { class: 'pills', role: 'group', 'aria-label': 'לאיזו ארוחה' });
  const drawSlots = () => redraw(slots, SLOTS.map((slot) => pill(slot.name, home.slot === slot.id, () => { home.slot = slot.id; drawSlots(); })));
  drawSlots();
  const error = h('p', { class: 'error-text', role: 'alert', hidden: true });
  const button = h('button', { type: 'submit', class: 'btn' }, 'צרי לי ארוחה');
  const submit = (event) => {
    event.preventDefault();
    busy(button, async () => {
      const { slot } = home;
      error.hidden = true;
      button.textContent = 'רגע, חושב...';
      try {
        const quick = filters.includes('מהיר') ? true : filters.includes('יש זמן לבשל') ? false : null;
        const result = await askAi('suggest_meal', { text: home.text.trim(), slot, date, quick });
        if (button.isConnected) openSuggestion(result, date, slot, () => { panel.close(); return draw(); });
      } catch (problem) {
        error.textContent = problem.message.replace('אפשר להזין ידנית.', 'אפשר לבחור ארוחה מהתפריט.');
        error.hidden = false;
      } finally {
        button.textContent = 'צרי לי ארוחה';
      }
    });
  };
  const panel = openSheet('מה יש לי בבית?', h('form', { class: 'stack', onSubmit: submit }, field('המצרכים שיש לי', input),
    inKitchen.length > 0 && h('button', { type: 'button', class: 'btn text', onClick: fill }, 'להוסיף ממה שרשום במטבח שלי'), slots, error, button));
}

function openSuggestion({ meal, note }, date, slot, draw) {
  const button = h('button', { type: 'button', class: 'btn', onClick: () => busy(button, async () => {
    try {
      await setMeal(date, slot, await addMeal(slot, meal));
      dialog.close();
      home.text = '';
      toast('הארוחה נכנסה לתפריט ✓');
      await draw();
    } catch (error) {
      console.error(error);
      saveFailed('הארוחה');
    }
  }) }, 'הוספה לתפריט של היום');
  const dialog = openSheet(meal.name, h('div', { class: 'stack' },
    note && h('p', {}, note),
    recipe(meal),
    h('div', { class: 'two' }, button, h('button', { type: 'button', class: 'btn cancel', onClick: () => dialog.close() }, 'ביטול'))));
}

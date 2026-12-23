import { DAY_LETTERS, DAY_NAMES, SLOTS, addDays, findReplacements, isForTomorrow, isReadyFrom, isReplaced, isSkipped, planDays, shortDate, sumItems, today, weekStart, weekday } from '../calc.js';
import { addMeal, getDay, setMeal, state } from '../data.js';
import { atHome } from '../groceries.js';
import { freshness } from '../kitchen.js';
import { askAi } from '../ai.js';
import { mealPicture } from '../food-pictures.js';
import { nutrition, recipe } from '../meal-view.js';
import { busy, field, h, icon, openSheet, redraw, saveFailed, screenHead, toast, weekPicker } from '../ui.js';
import { openShopping } from './shopping.js';
import { keepDraft } from '../update.js';

// Meals that are cooked once for two days
export const READY = 'כבר מוכן מאתמול';
export const DOUBLE = 'לבשל כפול, גם למחר';

let selected = null;
let filters = [];
let filterList = null;
// What was typed stays when the screen is drawn again
const home = { text: '', slot: 'lunch' };
keepDraft(() => Boolean(home.text.trim()));

export async function renderMenu() {
  const now = today();
  const start = weekStart(now);
  if (!selected || selected < start || selected > addDays(start, 13)) selected = now;
  filterList ??= await fetch('data/filters.json').then((response) => response.json());
  const screen = h('div', { class: 'screen' });

  const draw = async () => {
    const date = selected;
    const [before, day, after] = await Promise.all([-1, 0, 1].map((away) => getDay(addDays(date, away))));
    if (date !== selected) return;
    const cooking = (slot) => (isReadyFrom(before, day, slot, state.meals, now) ? READY : isForTomorrow(day, after, slot, state.meals) ? DOUBLE : null);
    const shownWeek = weekStart(date);
    const dates = planDays(shownWeek, state.profile.start_date);
    const meals = SLOTS.map((slot) => ({ slot, meal: day.menu[slot.id] })).filter((item) => item.meal);
    const pick = (next) => { selected = next; draw(); };
    const weekButton = (weekDate, name) => pill(name, shownWeek === weekDate, () => pick(weekDate === start ? now : weekDate));

    redraw(screen,
      screenHead('תפריט'),
      h('div', { class: 'stack' },
        h('div', { class: 'pills', role: 'group', 'aria-label': 'בחירת שבוע' }, weekButton(start, 'השבוע'), weekButton(addDays(start, 7), 'השבוע הבא')),
        weekPicker(dates, date, DAY_LETTERS, DAY_NAMES, pick),
        h('div', {}, h('h2', {}, `יום ${DAY_NAMES[weekday(date)]}, ${shortDate(date)}`),
          meals.length > 0 && h('p', {}, nutrition(sumItems(meals.map(({ meal }) => meal))))),
        date >= now && meals.length > 0 && filterPills(draw)),
      h('section', { class: 'meals' }, meals.length
        ? meals.map(({ slot, meal }) => mealCard(day, slot, meal, date >= now && cooking(slot.id), date >= now, draw))
        : h('p', {}, 'אין תפריט ליום הזה.')),
      date >= now && homeCard(date, draw),
      h('button', { type: 'button', class: 'row-link', onClick: () => openShopping() }, icon('cart'), h('h2', { class: 'h3' }, 'רשימת קניות'), icon('chevron')));
  };

  await draw();
  return screen;
}

const pill = (name, pressed, onClick) =>
  h('button', { type: 'button', class: 'pill', 'aria-label': name, 'aria-pressed': String(pressed), onClick }, pressed ? `✓ ${name}` : name);

// Two opposite filters cannot be chosen together
function filterPills(draw) {
  const toggle = ({ tag, opposite }) => {
    filters = filters.includes(tag) ? filters.filter((item) => item !== tag) : [...filters.filter((item) => item !== opposite), tag];
    draw();
  };
  return h('div', { class: 'stack small-gap' },
    h('p', { class: 'small', id: 'filters-title' }, 'מה מתאים לי כשאני מחליפה ארוחה:'),
    h('div', { class: 'pills', role: 'group', 'aria-labelledby': 'filters-title' },
      filterList.map((filter) => pill(filter.name, filters.includes(filter.tag), () => toggle(filter)))));
}

function mealCard(day, slot, meal, cooking, canChange, draw) {
  const replaced = isReplaced(day.food_log, slot.id);
  const eaten = replaced || day.food_log.some((entry) => entry.slot === slot.id && entry.source === 'menu');
  const image = mealPicture(meal.name);
  return h('article', { class: 'meal meal-row' },
    h('button', { type: 'button', class: 'meal-name with-picture', 'aria-label': `${slot.name}: ${meal.name}. הוראות הכנה`, onClick: () => openMeal(meal.id) },
      image && h('img', { class: 'meal-picture', src: image, alt: '' }),
      h('span', { class: 'grow' }, h('h3', {}, slot.name), h('span', {}, meal.name), h('small', {}, nutrition(meal)), cooking && h('small', {}, h('span', { class: 'tag' }, cooking)))),
    canChange && (eaten ? h('span', { class: 'done small' }, isSkipped(day.food_log, slot.id) ? 'לא אכלתי' : replaced ? '✓ תועד אוכל אחר' : '✓ נאכל') : swapButton(day.date, slot, meal, filters, draw)));
}

// Also used in "My day", without the filters, because they are not shown there
export function swapButton(date, slot, meal, chosenFilters, draw) {
  const button = h('button', { type: 'button', class: 'action', 'aria-label': `להחליף, ${slot.name}`, onClick: () => busy(button, async () => {
    try {
      const week = Array.from({ length: 7 }, (_, index) => addDays(weekStart(date), index));
      const menus = await Promise.all(week.map((other) => getDay(other)));
      const options = findReplacements(state.meals, meal, slot.id, chosenFilters, menus.map(({ menu }) => menu[slot.id]?.id));
      if (options.length) chooseMeal(date, slot, options, draw);
      else toast(chosenFilters.length ? 'אין ארוחה דומה שמתאימה למסננים. אפשר לבטל מסנן ולנסות שוב.' : 'אין כרגע ארוחה אחרת עם קלוריות דומות.', true);
    } catch (error) {
      console.error(error);
      toast('לא הצלחתי לטעון את הארוחות. בדקי את החיבור לאינטרנט ונסי שוב.', true);
    }
  }) }, 'להחליף');
  return button;
}

function chooseMeal(date, slot, options, draw) {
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
  const dialog = openSheet(`מה במקום? (${slot.name})`, h('ul', { class: 'rows' }, options.map((meal) => {
    const button = h('button', { type: 'button', class: 'meal-name', onClick: () => busy(button, () => choose(meal)) },
      h('span', { class: 'strong' }, meal.name), h('small', {}, nutrition(meal)));
    return h('li', {}, button);
  })));
}

export function openMeal(id) {
  const meal = state.meals.find((item) => item.id === id);
  if (meal) openSheet(meal.name, h('div', { class: 'stack' }, recipe(meal)));
}

// ---- What do I have at home ----

function homeCard(date, draw) {
  const input = h('textarea', { rows: '2', maxlength: '600', required: true, placeholder: 'למשל: ביצים, קישוא, אורז, טונה' });
  input.value = home.text;
  input.addEventListener('input', () => { home.text = input.value; });
  const { kitchen } = state.profile;
  const inKitchen = [...kitchen.items.filter((item) => freshness(item) !== 'over'), ...atHome(kitchen, today())].map((item) => item.name);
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
        if (button.isConnected) openSuggestion(result, date, slot, draw);
      } catch (problem) {
        error.textContent = problem.message.replace('אפשר להזין ידנית.', 'אפשר לבחור ארוחה מהתפריט.');
        error.hidden = false;
      } finally {
        button.textContent = 'צרי לי ארוחה';
      }
    });
  };
  return h('form', { class: 'card stack', onSubmit: submit },
    h('h2', {}, 'מה יש לי בבית?'), field('המצרכים שיש לי', input),
    inKitchen.length > 0 && h('button', { type: 'button', class: 'btn text', onClick: fill }, 'להוסיף ממה שרשום במטבח שלי'), slots, error, button);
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
  }) }, 'הוספה לתפריט');
  const dialog = openSheet(meal.name, h('div', { class: 'stack' },
    note && h('p', {}, note),
    recipe(meal),
    h('div', { class: 'two' }, button, h('button', { type: 'button', class: 'btn cancel', onClick: () => dialog.close() }, 'ביטול'))));
}

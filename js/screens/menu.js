import { DAY_LETTERS, DAY_NAMES, SLOTS, addDays, menuForDate, shortDate, today, weekStart, weekday } from '../calc.js';
import { getDay, state } from '../data.js';
import { h, openSheet, redraw, weekPicker } from '../ui.js';

let selected = null;

export async function renderMenu() {
  const now = today();
  const start = weekStart(now);
  if (!selected || selected < start || selected > addDays(start, 13)) selected = now;
  const screen = h('div', { class: 'stack' });

  const draw = async () => {
    const shownWeek = weekStart(selected);
    const dates = Array.from({ length: 7 }, (_, index) => addDays(shownWeek, index));
    // Past days and today come from the saved day. Later days come from the weekly plan.
    const menu = selected <= now ? (await getDay(selected)).menu : menuForDate(state.profile.menu_plan, state.meals, selected);
    const meals = SLOTS.map((slot) => ({ slot, meal: menu[slot.id] })).filter((item) => item.meal);
    const calories = meals.reduce((sum, { meal }) => sum + meal.calories, 0);
    const protein = meals.reduce((sum, { meal }) => sum + meal.protein, 0);
    const pick = (date) => { selected = date; draw(); };
    const weekButton = (weekDate, name) => h('button', {
      type: 'button', class: 'pill', 'aria-pressed': String(shownWeek === weekDate),
      onClick: () => pick(weekDate === start ? now : weekDate),
    }, shownWeek === weekDate ? `✓ ${name}` : name);

    redraw(screen,
      h('h1', { class: 'center' }, 'תפריט'),
      h('div', { class: 'pills', role: 'group', 'aria-label': 'בחירת שבוע' }, weekButton(start, 'השבוע'), weekButton(addDays(start, 7), 'השבוע הבא')),
      weekPicker(dates, selected, DAY_LETTERS, DAY_NAMES, pick),
      h('div', {}, h('h2', {}, `יום ${DAY_NAMES[weekday(selected)]}, ${shortDate(selected)}`),
        meals.length > 0 && h('p', {}, `${calories.toLocaleString('he-IL')} קלוריות · ${protein} גרם חלבון`)),
      ...(meals.length
        ? meals.map(({ slot, meal }) => h('button', { type: 'button', class: 'card meal-card', onClick: () => openMeal(meal.id) },
          h('h3', {}, slot.name), h('span', {}, meal.name), h('small', {}, `${meal.calories} קלוריות · ${meal.protein} גרם חלבון`)))
        : [h('p', { class: 'card' }, 'אין תפריט ליום הזה.')]));
  };

  await draw();
  return screen;
}

const amountText = ({ item, amount, unit }) => (unit === 'יחידה' ? `${amount} ${item}` : `${amount} ${unit} ${item}`);

export function openMeal(id) {
  const meal = state.meals.find((item) => item.id === id);
  if (!meal) return;
  openSheet(meal.name, h('div', { class: 'stack' },
    h('p', {}, `${meal.calories} קלוריות · ${meal.protein} גרם חלבון `, h('span', { class: 'tag' }, 'הערכה')),
    h('h3', {}, 'מצרכים למנה'),
    h('ul', { class: 'list' }, meal.ingredients.map((ingredient) => h('li', {}, amountText(ingredient)))),
    h('h3', {}, 'הוראות הכנה'),
    h('ol', { class: 'list' }, meal.steps.map((step) => h('li', {}, step)))));
}

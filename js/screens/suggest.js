// "What should I eat now?": a few options at a time, and choosing one adds it to the day
import { addEntry } from '../calc.js';
import { eatPortion, loadKitchen, loadShop, state, updateDay } from '../data.js';
import { nutrition, recipe } from '../meal-view.js';
import { suggestNow } from '../suggest.js';
import { busy, h, openSheet, redraw, saveFailed, toast } from '../ui.js';
import { portionsText, untilText } from './kitchen.js';

const PAGE = 3;

export async function openSuggestions({ day, left, ready, onSaved }) {
  const body = h('div', { class: 'stack' }, h('p', { role: 'status' }, 'רגע, בודק מה יש...'));
  const dialog = openSheet('מה כדאי לאכול עכשיו?', body);

  const save = async (name, action) => {
    try {
      await action();
      dialog.close();
      toast(`${name}: נוסף ליום ✓`);
    } catch (error) {
      console.error(error);
      saveFailed('הארוחה');
    }
    await onSaved();
  };

  const eatMeal = ({ meal, slot, onMenu }, id) => save(meal.name, () => updateDay(day.date, (next) => {
    if (next.food_log.some((entry) => entry.id === id)) return;
    next.food_log = addEntry(next.food_log, {
      id, slot, source: onMenu ? 'menu' : 'bank', place: 'home', estimated: true, photo_path: null, time: new Date().toISOString(),
      items: [{ name: meal.name, amount: 'מנה', calories: meal.calories, protein: meal.protein }],
    });
  }));

  try {
    const [shop] = await Promise.all([loadShop(), loadKitchen()]);
    const { fits, options } = suggestNow({ day, left, ready, shop, meals: state.meals, kitchen: state.profile.kitchen });
    let first = 0;

    const reason = ({ onMenu, isReady, missing }) => [
      isReady ? 'כבר מוכן מאתמול' : onMenu && 'מהתפריט של היום',
      !isReady && (missing.length ? `לא רשום שיש בבית: ${missing.slice(0, 3).join(', ')}${missing.length > 3 ? ` ועוד ${missing.length - 3}` : ''}` : 'הכול בבית'),
    ].filter(Boolean).join(' · ');

    const showMeal = (option) => {
      const id = crypto.randomUUID();
      const button = h('button', { type: 'button', class: 'btn', onClick: () => busy(button, () => eatMeal(option, id)) }, 'אכלתי את זה');
      redraw(body, h('h3', {}, option.meal.name), h('p', { class: 'small' }, reason(option)), recipe(option.meal),
        h('div', { class: 'two' }, button, h('button', { type: 'button', class: 'btn second', onClick: showList }, 'חזרה')));
    };
    const row = (option) => {
      const { item, meal } = option;
      if (meal) {
        return h('li', {}, h('button', { type: 'button', class: 'meal-name', onClick: () => showMeal(option) },
          h('span', { class: 'strong' }, meal.name), h('small', {}, nutrition(meal)), h('small', {}, reason(option))));
      }
      const button = h('button', { type: 'button', class: 'pill', 'aria-label': `אכלתי מנה: ${item.name}`, onClick: () => busy(button, () => save(item.name, () => eatPortion(day.date, option.slot, item))) }, 'אכלתי מנה');
      return h('li', {}, h('div', { class: 'meal-name' }, h('span', { class: 'strong' }, item.name),
        h('small', {}, nutrition({ calories: item.calories, protein: item.protein ?? 0 })), h('small', {}, `מהמקרר · ${portionsText(item)} · ${untilText(item)}`)), button);
    };
    const showList = () => redraw(body,
      h('p', {}, fits ? `נשארו לך ${left.toLocaleString('he-IL')} קלוריות להיום.` : 'אין משהו שנכנס בדיוק במה שנשאר להיום. אם את רעבה, אלה האפשרויות הקלות.'),
      h('ul', { class: 'rows' }, options.slice(first, first + PAGE).map(row)),
      options.length > PAGE && h('button', { type: 'button', class: 'btn text', onClick: () => { first = first + PAGE < options.length ? first + PAGE : 0; showList(); } }, 'הצעות אחרות'));
    showList();
  } catch (error) {
    console.error(error);
    redraw(body, h('p', { class: 'error-text', role: 'alert' }, 'לא הצלחתי לטעון את ההצעות. בדקי את החיבור לאינטרנט ונסי שוב.'));
  }
}

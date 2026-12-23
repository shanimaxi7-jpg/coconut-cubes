// Ideas for a meal: a few options at a time, and choosing one adds it to the day
import { addEntry } from '../calc.js';
import { eatPortion, loadKitchen, loadShop, state, updateDay, updateKitchen } from '../data.js';
import { nutrition, recipe } from '../meal-view.js';
import { setToBuy } from '../groceries.js';
import { boxPicture, mealPicture } from '../food-pictures.js';
import { suggestNow } from '../suggest.js';
import { busy, h, icon, openSheet, redraw, saveFailed, toast } from '../ui.js';
import { portionsText, untilText } from './kitchen.js';

const PAGE = 3;

// The band in "My day", with the first idea from what is at home
export async function ideasBand(options) {
  let first = null;
  try {
    first = suggestNow({ ...options, shop: await loadShop(), meals: state.meals, kitchen: state.profile.kitchen }).home[0];
  } catch (error) {
    console.error(error);
  }
  const image = first && (first.item ? boxPicture(first.item) : mealPicture(first.meal.name));
  return h('button', { type: 'button', class: 'card ideas', onClick: () => openSuggestions(options) },
    h('span', { class: 'ideas-title' }, icon('bulb'), 'רעיונות לארוחה'),
    h('span', { class: 'small' }, 'ממה שיש בבית, לפי הקלוריות שנשארו'),
    h('span', { class: 'ideas-row' },
      image && h('img', { class: 'meal-picture', src: image, alt: '' }),
      h('span', { class: 'grow' }, first && [h('span', { class: 'strong' }, `למשל: ${(first.item ?? first.meal).name}`),
        h('small', {}, first.item ? `${portionsText(first.item)} · ${untilText(first.item)}` : nutrition(first.meal))]),
      h('span', { class: 'round' }, icon('chevron'))));
}

export async function openSuggestions({ day, left, ready, onSaved }) {
  const body = h('div', { class: 'stack' }, h('p', { role: 'status' }, 'רגע, בודק מה יש...'));
  const dialog = openSheet('רעיונות לארוחה', body);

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
    const { fits, home, ideas } = suggestNow({ day, left, ready, shop, meals: state.meals, kitchen: state.profile.kitchen });
    const first = { home: 0, ideas: 0 };

    const reason = ({ onMenu, isReady, missing }) => [
      isReady ? 'כבר מוכן מאתמול' : onMenu && 'מהתפריט של היום',
      !isReady && (missing.length ? `לא רשום שיש בבית: ${missing.slice(0, 3).join(', ')}${missing.length > 3 ? ` ועוד ${missing.length - 3}` : ''}` : 'הכול בבית'),
    ].filter(Boolean).join(' · ');

    // One tap puts everything that is missing on the shopping list. The list already has the meals of the menu.
    const buyButton = ({ meal, missing, onMenu }) => {
      const isListed = () => missing.every((name) => state.profile.kitchen.to_buy.includes(name));
      if (!missing.length || onMenu) return null;
      const button = h('button', { type: 'button', class: 'pill', disabled: isListed(), 'aria-label': `להוסיף לקניות מה שחסר: ${meal.name}`, onClick: () => busy(button, async () => {
        try {
          await updateKitchen((kitchen) => { for (const name of missing) setToBuy(kitchen, name); });
          button.textContent = 'ברשימה ✓';
          toast(`נוסף לרשימת הקניות: ${missing.join(', ')}`);
        } catch (error) {
          console.error(error);
          saveFailed('הרשימה');
        }
      }) }, isListed() ? 'ברשימה ✓' : 'לקניות');
      return button;
    };

    const showMeal = (option) => {
      const id = crypto.randomUUID();
      const button = h('button', { type: 'button', class: 'btn', onClick: () => busy(button, () => eatMeal(option, id)) }, 'אכלתי את זה');
      redraw(body, h('h3', {}, option.meal.name), h('p', { class: 'small' }, reason(option)), buyButton(option), recipe(option.meal),
        h('div', { class: 'two' }, button, h('button', { type: 'button', class: 'btn second', onClick: showList }, 'חזרה')));
    };
    const row = (option) => {
      const { item, meal } = option;
      if (meal) {
        return h('li', {}, h('button', { type: 'button', class: 'meal-name', onClick: () => showMeal(option) },
          h('span', { class: 'strong' }, meal.name), h('small', {}, nutrition(meal)), h('small', {}, reason(option))), buyButton(option));
      }
      const button = h('button', { type: 'button', class: 'pill', 'aria-label': `אכלתי מנה: ${item.name}`, onClick: () => busy(button, () => save(item.name, () => eatPortion(day.date, option.slot, item))) }, 'אכלתי מנה');
      return h('li', {}, h('div', { class: 'meal-name' }, h('span', { class: 'strong' }, item.name),
        h('small', {}, nutrition({ calories: item.calories, protein: item.protein ?? 0 })), h('small', {}, `מהמקרר · ${portionsText(item)} · ${untilText(item)}`)), button);
    };
    const group = (key, title, options, more, empty) => [
      title && h('h3', {}, title),
      options.length ? h('ul', { class: 'rows' }, options.slice(first[key], first[key] + PAGE).map(row)) : h('p', { class: 'small' }, empty),
      options.length > PAGE && h('button', { type: 'button', class: 'btn text', onClick: () => { first[key] = first[key] + PAGE < options.length ? first[key] + PAGE : 0; showList(); } }, more),
    ];
    const showList = () => (fits
      ? redraw(body,
        h('p', {}, `נשארו לך ${left.toLocaleString('he-IL')} קלוריות להיום.`),
        group('home', 'ממה שיש לך ומהתפריט', home, 'עוד ממה שיש לי', 'עוד לא רשום בבית מספיק לארוחה שמתאימה עכשיו.'),
        group('ideas', 'רעיונות נוספים', ideas, 'רעיונות אחרים', 'אין כרגע רעיון נוסף שמתאים לקלוריות שנשארו.'))
      : redraw(body,
        h('p', {}, 'אין משהו שנכנס בדיוק במה שנשאר להיום. אם את רעבה, אלה האפשרויות הקלות.'),
        group('ideas', null, ideas)));
    showList();
  } catch (error) {
    console.error(error);
    redraw(body, h('p', { class: 'error-text', role: 'alert' }, 'לא הצלחתי לטעון את ההצעות. בדקי את החיבור לאינטרנט ונסי שוב.'));
  }
}

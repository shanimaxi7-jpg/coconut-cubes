// Drinks of the day: one tap adds a cup, and its calories count like food
import { DRINK, addCup, cupsOf, removeCup } from '../calc.js';
import { saveProfile, state } from '../data.js';
import { drinkPicture } from '../food-pictures.js';
import { busy, field, h, numberInput, openSheet, readNumber, saveFailed, sectionTitle, toast } from '../ui.js';
import { openLog } from './log.js';

const WATER = { id: 'water', name: 'מים', calories: 0, protein: 0 };
let isOpen = false;

export function drinksCard(day, change, draw, loggedEntry) {
  const { drinks } = state.profile;
  const row = (drink) => {
    const count = cupsOf(day.food_log, drink.id);
    const press = (label, sign, mutate, disabled = false) => {
      const button = h('button', { type: 'button', class: 'cup-btn', 'aria-label': label, disabled, onClick: () => busy(button, () => change(mutate)) }, sign);
      return button;
    };
    const image = drinkPicture(drink.name);
    const text = [h('span', {}, drink.name), h('small', {}, drink === WATER ? 'בלי קלוריות' : `${drink.calories} קלוריות לכוס`)];
    return h('div', { class: 'logged' },
      image && h('img', { class: 'small-picture', src: image, alt: '' }),
      drink === WATER
        ? h('div', { class: 'meal-name' }, text)
        : h('button', { type: 'button', class: 'meal-name', 'aria-label': `${drink.name}, ${drink.calories} קלוריות לכוס. עריכה`, onClick: () => openDrink(drink, draw) }, text),
      press(`להוריד כוס, ${drink.name}`, '−', (next) => { next.food_log = removeCup(next.food_log, drink.id); }, count === 0),
      h('strong', { class: 'cup-count', 'aria-label': `${count} כוסות, ${drink.name}` }, String(count)),
      press(`להוסיף כוס, ${drink.name}`, '+', (next) => { next.food_log = addCup(next.food_log, drink); }));
  };
  // The first two drinks, water and what was drunk today are always in view
  const isInView = (drink, index) => index < 2 || cupsOf(day.food_log, drink.id) > 0;
  const more = drinks.filter((drink, index) => !isInView(drink, index));
  const other = day.food_log.filter((entry) => entry.slot === DRINK.id && !entry.cups);
  return h('section', { class: 'card', 'aria-label': 'שתייה' },
    sectionTitle('glass', 'שתייה'),
    drinks.filter(isInView).map(row), row(WATER),
    other.map(loggedEntry),
    h('details', { class: 'more-drinks', open: isOpen, onToggle: (event) => { isOpen = event.target.open; } }, h('summary', {}, 'עוד משקאות'),
      more.map(row),
      h('div', { class: 'swap-row' },
        h('button', { type: 'button', class: 'btn text', onClick: () => openLog({ date: day.date, slot: DRINK.id, onSaved: draw }) }, 'לכתוב מה שתיתי'),
        h('button', { type: 'button', class: 'btn text', onClick: () => openDrink(null, draw) }, '+ משקה קבוע'))));
}

function openDrink(drink, draw) {
  const name = h('input', { type: 'text', required: true, maxlength: '60', placeholder: 'למשל: תה עם דבש' });
  name.value = drink?.name ?? '';
  const calories = numberInput(drink?.calories ?? null, { max: '1000', step: '1', required: true });
  const protein = numberInput(drink?.protein ?? null, { max: '100', step: '1' });
  const store = (button, drinks) => busy(button, async () => {
    try {
      await saveProfile({ drinks });
      dialog.close();
      toast('נשמר ✓');
      await draw();
    } catch (error) {
      console.error(error);
      saveFailed('המשקה');
    }
  });
  const button = h('button', { type: 'submit', class: 'btn' }, 'שמירה');
  const save = (event) => {
    event.preventDefault();
    if (!name.value.trim()) { name.value = ''; name.reportValidity(); return; }
    const saved = { id: drink?.id ?? crypto.randomUUID(), name: name.value.trim(), calories: Math.round(readNumber(calories)), protein: Math.round(readNumber(protein) ?? 0) };
    const { drinks } = state.profile;
    store(button, drink ? drinks.map((other) => (other.id === drink.id ? saved : other)) : [...drinks, saved]);
  };
  const remove = drink && h('button', { type: 'button', class: 'btn cancel', onClick: () => store(remove, state.profile.drinks.filter(({ id }) => id !== drink.id)) }, 'הסרה מהרשימה');
  const dialog = openSheet(drink ? 'עריכת משקה' : 'משקה קבוע חדש', h('form', { class: 'stack', onSubmit: save },
    field('שם', name), h('div', { class: 'two' }, field('קלוריות לכוס', calories), field('חלבון לכוס (ג׳)', protein)),
    drink && h('p', { class: 'small' }, 'השינוי חל על הכוסות הבאות. מה שכבר נרשם נשאר.'),
    button, remove));
}

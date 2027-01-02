// Drinks of the day: one tap adds a cup, and its calories count like food
import { autoProtein } from '../auto-protein.js';
import { DRINK, addCup, countCups, cupsNumber, cupsOf, cupsText, dayTotals, removeCup } from '../calc.js';
import { saveProfile, state } from '../data.js';
import { drinkPicture } from '../food-pictures.js';
import { busy, field, h, icon, numberInput, openSheet, readNumber, row, saveFailed, toast } from '../ui.js';
import { openLog } from './log.js';

const WATER = { id: 'water', name: 'מים', calories: 0, protein: 0 };

// One line for "My day": what was drunk, and one tap for a cup of the first drink or of water
export function drinksLine(day, change, onOpen) {
  const entries = day.food_log.filter((entry) => entry.slot === DRINK.id);
  const cups = entries.reduce((sum, entry) => sum + (entry.cups ? countCups(entry.cups) : 1), 0);
  const note = cups ? `${cupsText(cups)} · ${Math.round(dayTotals(entries).calories)} קל׳` : 'עוד לא נרשם';
  const quick = [state.profile.drinks[0], WATER].filter(Boolean).map((drink) => {
    const image = drinkPicture(drink.name);
    const button = h('button', { type: 'button', class: 'quick-cup', 'aria-label': `להוסיף כוס, ${drink.name}`, onClick: () => busy(button, () => change((next) => { next.food_log = addCup(next.food_log, drink); })) },
      image ? h('img', { src: image, alt: '' }) : icon('glass'), '+');
    return button;
  });
  return row({ lead: icon('glass'), name: DRINK.name, note, label: `שתייה: ${note}. כל המשקאות`, onClick: onOpen }, quick);
}

// Everything about drinks, in a panel
export function drinksPanel(day, change, draw, loggedEntry) {
  const { drinks } = state.profile;
  const drinkRow = (drink) => {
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
      press(`להוריד את האחרונה, ${drink.name}`, '−', (next) => { next.food_log = removeCup(next.food_log, drink.id); }, count === 0),
      h('strong', { class: 'cup-count', 'aria-label': `${cupsText(count)}, ${drink.name}` }, cupsNumber(count)),
      press(`להוסיף כוס, ${drink.name}`, '+', (next) => { next.food_log = addCup(next.food_log, drink); }),
      press(`להוסיף חצי כוס, ${drink.name}`, '\u2066+½\u2069', (next) => { next.food_log = addCup(next.food_log, drink, 0.5); }));
  };
  return [
    h('div', {}, drinks.map(drinkRow), drinkRow(WATER), day.food_log.filter((entry) => entry.slot === DRINK.id && !entry.cups).map(loggedEntry)),
    h('div', { class: 'swap-row' },
      h('button', { type: 'button', class: 'btn text', onClick: () => openLog({ date: day.date, slot: DRINK.id, onSaved: draw }) }, 'לכתוב מה שתיתי'),
      h('button', { type: 'button', class: 'btn text', onClick: () => openDrink(null, draw) }, '+ משקה קבוע')),
  ];
}

function openDrink(drink, draw) {
  const name = h('input', { type: 'text', required: true, maxlength: '60', placeholder: 'למשל: תה עם דבש' });
  name.value = drink?.name ?? '';
  const calories = numberInput(drink?.calories ?? null, { max: '1000', step: '1', required: true });
  const protein = numberInput(drink?.protein ?? null, { max: '100', step: '1' });
  const note = h('p', { class: 'small', 'aria-live': 'polite' });
  const auto = autoProtein({
    food: () => name.value.trim() && `כוס ${name.value.trim()}`, calories, protein, from: drink, say: (text) => { note.textContent = text; },
  });
  if (!drink) name.addEventListener('input', auto.foodTyped);
  calories.addEventListener('input', auto.caloriesTyped);
  protein.addEventListener('input', auto.proteinTyped);
  // drinks: gives the list to save, after the protein is there
  const store = (button, drinks) => busy(button, async () => {
    try {
      await auto.settle();
      await saveProfile({ drinks: drinks() });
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
    const saved = () => ({ id: drink?.id ?? crypto.randomUUID(), name: name.value.trim(), calories: Math.round(readNumber(calories)), protein: Math.round(readNumber(protein) ?? 0) });
    const { drinks } = state.profile;
    store(button, () => (drink ? drinks.map((other) => (other.id === drink.id ? saved() : other)) : [...drinks, saved()]));
  };
  const remove = drink && h('button', { type: 'button', class: 'btn cancel', onClick: () => store(remove, () => state.profile.drinks.filter(({ id }) => id !== drink.id)) }, 'הסרה מהרשימה');
  const dialog = openSheet(drink ? 'עריכת משקה' : 'משקה קבוע חדש', h('form', { class: 'stack', onSubmit: save },
    field('שם', name), h('div', { class: 'two' }, field('קלוריות לכוס', calories), field('חלבון לכוס (ג׳)', protein)), note,
    drink && h('p', { class: 'small' }, 'השינוי חל על הכוסות הבאות. מה שכבר נרשם נשאר.'),
    button, remove));
}

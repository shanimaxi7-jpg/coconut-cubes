// The button in the middle of the bar: adds food or a drink to today, from every screen
import { EXTRA, SLOTS, addCup, cupsOf, dayTotals, today } from '../calc.js';
import { state, updateDay } from '../data.js';
import { drinkPicture } from '../food-pictures.js';
import { busy, h, icon, openSheet, redraw, saveFailed, toast } from '../ui.js';
import { openPortions } from './kitchen.js';
import { openLog } from './log.js';
import { READY, cookingOn } from './menu.js';
import { openSuggestions } from './suggest.js';
import { openSweet } from './sweet.js';

export async function openAdd(onSaved) {
  const date = today();
  const { day, cooking } = await cookingOn(date);
  let slot = SLOTS.find(({ id }) => !day.food_log.some((entry) => entry.slot === id)) ?? EXTRA;

  const slots = h('div', { class: 'pills', role: 'group', 'aria-label': 'לאיזו ארוחה' });
  const drawSlots = () => redraw(slots, [...SLOTS, EXTRA].map((option) =>
    h('button', { type: 'button', class: 'pill', 'aria-label': option.name, 'aria-pressed': String(option === slot), onClick: () => { slot = option; drawSlots(); } }, option.name)));
  drawSlots();

  const go = (open) => { dialog.close(); open(); };
  const tile = (iconName, name, onClick) => h('button', { type: 'button', class: 'tile', onClick }, icon(iconName), name);
  const picker = h('input', { type: 'file', accept: 'image/*', hidden: true, onChange: () => {
    const [file] = picker.files;
    if (file) go(() => openLog({ date, slot: slot.id, file, onSaved }));
  } });

  const drinks = h('div', { class: 'drink-tiles' });
  const drawDrinks = (foodLog) => redraw(drinks, state.profile.drinks.map((drink) => {
    const count = cupsOf(foodLog, drink.id);
    const image = drinkPicture(drink.name);
    const button = h('button', { type: 'button', class: 'tile', 'aria-label': `להוסיף כוס: ${drink.name}`, onClick: () => busy(button, async () => {
      try {
        const saved = await updateDay(date, (next) => { next.food_log = addCup(next.food_log, drink); });
        toast(`${drink.name}: נוספה כוס ✓`);
        drawDrinks(saved.food_log);
        onSaved();
      } catch (error) {
        console.error(error);
        saveFailed('הכוס');
      }
    }) }, image ? h('img', { src: image, alt: '' }) : icon('glass'), drink.name, count > 0 && h('small', {}, `היום: ${count}`));
    return button;
  }));
  drawDrinks(day.food_log);

  const ideas = () => openSuggestions({
    day, ready: SLOTS.map(({ id }) => id).filter((id) => cooking(id) === READY),
    left: Math.round(state.profile.calorie_target - dayTotals(day.food_log).calories), onSaved,
  });
  const dialog = openSheet('מה להוסיף?', h('div', { class: 'stack' },
    h('h3', {}, 'אוכל'), slots,
    h('div', { class: 'three' },
      tile('write', 'לכתוב', () => go(() => openLog({ date, slot: slot.id, onSaved }))),
      tile('camera', 'לצלם', () => picker.click()),
      tile('fridge', 'מהמקרר', () => go(() => openPortions(date, slot, onSaved)))),
    picker,
    h('div', { class: 'two' },
      tile('bulb', 'רעיונות לארוחה', () => go(ideas)),
      tile('sweet', 'בא לי מתוק', () => go(() => openSweet(date, onSaved)))),
    state.profile.drinks.length > 0 && [h('h3', {}, 'שתייה'), drinks]));
}

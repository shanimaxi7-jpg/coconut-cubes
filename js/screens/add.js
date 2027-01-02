// The button in the middle of the bar: adds food or a drink to today, from every screen
import { DAY_NAMES, EXTRA, NIGHT, SLOTS, addCup, addDays, cupsNumber, cupsOf, isLateNight, timeText, today, weekday } from '../calc.js';
import { getDay, state, updateDay } from '../data.js';
import { nextSlot } from '../day-plan.js';
import { drinkPicture } from '../food-pictures.js';
import { busy, h, icon, openFrom, openSheet, redraw, saveFailed, toast } from '../ui.js';
import { openPortions } from './kitchen.js';
import { openLog } from './log.js';
import { openSweet } from './sweet.js';

export async function openAdd(onSaved, chosen = {}) {
  const now = today();
  const day = await getDay(now);
  // After midnight a night meal belongs to the day that is ending, and this can be changed
  const isLate = isLateNight(timeText(new Date()));
  let slot = chosen.slot ?? (isLate ? NIGHT : SLOTS.find(({ id }) => id === nextSlot(day)) ?? NIGHT);
  let date = chosen.date ?? (isLate ? addDays(now, -1) : now);

  const slots = h('div', { class: 'pills', role: 'group', 'aria-label': 'לאיזו ארוחה' });
  const drawSlots = () => redraw(slots, [...SLOTS, NIGHT, EXTRA].map((option) =>
    h('button', { type: 'button', class: 'pill', 'aria-label': option.name, 'aria-pressed': String(option === slot), onClick: () => { slot = option; drawSlots(); } }, option.name)));
  drawSlots();
  const days = h('div', { class: 'pills', role: 'group', 'aria-label': 'לאיזה יום לרשום' });
  const drawDays = () => redraw(days, isLate && [addDays(now, -1), now].map((option) =>
    h('button', { type: 'button', class: 'pill', 'aria-pressed': String(option === date), onClick: async () => { date = option; drawDays(); drawDrinks((await getDay(date)).food_log); } }, `${option === now ? 'היום' : 'אתמול'}, יום ${DAY_NAMES[weekday(option)]}`)));

  const go = (open) => { dialog.close(); openFrom(() => openAdd(onSaved, { slot, date }), open); };
  const tile = (iconName, name, onClick) => h('button', { type: 'button', class: 'tile', onClick }, icon(iconName), name);
  const picker = h('input', { type: 'file', accept: 'image/*', hidden: true, onChange: () => {
    const [file] = picker.files;
    if (file) go(() => openLog({ date, slot: slot.id, file, onSaved }));
  } });

  let part = 1;
  const sizes = h('div', { class: 'pills', role: 'group', 'aria-label': 'כמה בכוס' });
  const drawSizes = () => redraw(sizes, [[1, 'כוס'], [0.5, 'חצי כוס']].map(([size, text]) =>
    h('button', { type: 'button', class: 'pill', 'aria-pressed': String(size === part), onClick: () => { part = size; drawSizes(); } }, text)));
  drawSizes();
  const drinks = h('div', { class: 'drink-tiles' });
  const drawDrinks = (foodLog) => redraw(drinks, state.profile.drinks.map((drink) => {
    const count = cupsOf(foodLog, drink.id);
    const image = drinkPicture(drink.name);
    const button = h('button', { type: 'button', class: 'tile', 'aria-label': `להוסיף: ${drink.name}`, onClick: () => busy(button, async () => {
      const size = part;
      try {
        const saved = await updateDay(date, (next) => { next.food_log = addCup(next.food_log, drink, size); });
        toast(`${drink.name}: נוספה ${size === 1 ? 'כוס' : 'חצי כוס'} ✓`);
        drawDrinks(saved.food_log);
        onSaved();
      } catch (error) {
        console.error(error);
        saveFailed('הכוס');
      }
    }) }, image ? h('img', { src: image, alt: '' }) : icon('glass'), drink.name, count > 0 && h('small', {}, `היום: ${cupsNumber(count)}`));
    return button;
  }));
  drawDays();
  drawDrinks((await getDay(date)).food_log);

  const dialog = openSheet('מה להוסיף?', h('div', { class: 'stack' },
    days, slots,
    h('div', { class: 'four' },
      tile('write', 'לכתוב', () => go(() => openLog({ date, slot: slot.id, onSaved }))),
      tile('camera', 'לצלם', () => picker.click()),
      tile('fridge', 'מהמקרר', () => go(() => openPortions(date, slot, onSaved))),
      tile('sweet', 'בא לי מתוק', () => go(() => openSweet(date, onSaved)))),
    picker,
    state.profile.drinks.length > 0 && [h('div', { class: 'title-line' }, h('h3', { class: 'grow' }, 'שתייה'), sizes), drinks]));
}

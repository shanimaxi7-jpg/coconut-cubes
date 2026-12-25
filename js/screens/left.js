// "Is any left?", under a meal that nearly finished a dish from the fridge. It can be left without an answer.
import { mealToAskAfter, setLeft } from '../leftovers.js';
import { loadShop, state, updateKitchen } from '../data.js';
import { busy, h, openSheet, saveFailed, toast } from '../ui.js';

const ANSWERS = [
  { level: 'none', name: 'נגמר', done: (name) => `${name}: ירד מהמקרר ✓` },
  { level: 'little', name: 'נשאר קצת', done: () => 'רשמתי שנשאר קצת ✓' },
  { level: 'much', name: 'נשאר הרבה', done: () => 'רשמתי שנשאר הרבה ✓' },
];

// The dishes to ask about under this meal
export const dishesToAsk = (shop, entry) => {
  const ids = new Set([entry.box?.id, ...entry.items.map(({ box }) => box?.id)].filter(Boolean));
  return state.profile.kitchen.items.filter((item) => ids.has(item.id) && mealToAskAfter(shop, item, state.history) === entry.id);
};

export function leftLine(item, onAnswered) {
  return h('div', { class: 'left-line', role: 'group', 'aria-label': `נשאר ${item.name}?` }, h('span', {}, `נשאר ${item.name}?`),
    h('div', { class: 'pills' }, ANSWERS.map(({ level, name, done }) => {
      const button = h('button', { type: 'button', class: 'pill', onClick: () => busy(button, async () => {
        try {
          await updateKitchen((kitchen) => setLeft(kitchen, item.id, level, state.history));
        } catch (error) {
          console.error(error);
          saveFailed('המקרר');
          return;
        }
        toast(done(item.name));
        await onAnswered();
      }) }, name);
      return button;
    })));
}

// After a meal that was saved where the meals of the day are not in view. boxIds: the dishes that it came from.
export async function askWhatIsLeft(boxIds, onAnswered = () => {}) {
  const shop = await loadShop();
  const ask = () => state.profile.kitchen.items.filter((item) => boxIds.includes(item.id) && mealToAskAfter(shop, item, state.history));
  if (!ask().length) return;
  const body = h('div', { class: 'stack' });
  const dialog = openSheet('נשמר ✓', body);
  const draw = () => {
    const items = ask();
    if (!items.length) { dialog.close(); return; }
    body.replaceChildren(...items.map((item) => leftLine(item, async () => { draw(); await onAnswered(); })),
      h('button', { type: 'button', class: 'btn text', onClick: () => dialog.close() }, 'לא עכשיו'));
  };
  draw();
}

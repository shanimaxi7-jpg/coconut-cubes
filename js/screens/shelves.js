// The pictures of my kitchen: the fridge and the pantry, with what is really at home on their shelves
import { groceryPicture } from '../food-pictures.js';
import { h } from '../ui.js';

const PICTURES = [
  { name: 'מקרר ומקפיא', image: 'images/kitchen/fridge.webp' },
  { name: 'מזווה', image: 'images/kitchen/pantry.webp' },
];

// From the top shelf to the bottom one, with the topics of the shopping list that stand on each
const PANTRY = [
  { name: 'שמנים, רטבים ותבלינים', rows: ['shelf-1'], groups: ['שמנים, רטבים ותבלינים'] },
  { name: 'שימורים ויבשים', rows: ['shelf-2', 'shelf-3'], groups: ['שימורים ומוצרים יבשים'] },
  { name: 'לחם ושונות', rows: ['shelf-4'], groups: ['לחם ומאפים', 'ניקיון ובית', 'שונות'] },
  { name: 'ירקות, פירות ועוד', rows: ['shelf-5'], groups: ['ירקות ופירות', 'בשר ודגים', 'מקרר וביצים', 'קפואים'] },
];
const IN_ROW = 5;

// contents: the element of each page. They are filled again on every change, and the page that is shown stays.
export function kitchenPages(contents, onShow) {
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  let shown = 0;
  const track = h('div', { class: 'kitchen-pages', onScroll: () => {
    const page = Math.round(Math.abs(track.scrollLeft) / track.clientWidth);
    if (page !== shown) { shown = page; onShow(page); }
  } }, contents.map((content, index) => h('section', { 'aria-label': PICTURES[index].name }, content)));
  // In Hebrew the second page is on the left, and there the position is negative
  const goTo = (index, isFirst = false) => track.scrollTo({ left: -index * track.clientWidth, behavior: isFirst || calm.matches ? 'instant' : 'smooth' });
  return { view: h('div', { class: 'kitchen-view' }, track), goTo };
}

const picture = (index, ...content) =>
  h('div', { class: `kitchen-picture ${index ? 'pantry' : 'fridge'}` }, h('img', { class: 'furniture', src: PICTURES[index].image, alt: '', width: 1100, height: 1650 }), content);

// When there is no place for all, the last place opens the rest
function place(list, room, view, openAll) {
  if (list.length <= room) return list.map(view);
  const shown = list.slice(0, room - 1);
  const hidden = list.length - shown.length;
  return [...shown.map(view), h('button', { type: 'button', class: 'more-food', 'aria-label': `עוד ${hidden}, הצגת הכול`, onClick: openAll }, `עוד ${hidden}`)];
}

// Products with a picture come first, so they are the ones that stand on the shelf
const picturesFirst = (names) => [...names].sort((a, b) => Boolean(groceryPicture(b)) - Boolean(groceryPicture(a)));

// Without a picture it is a plain jar with the name on it. ending: { state, text } when it ends soon.
function product(name, open, ending) {
  const image = groceryPicture(name);
  return h('button', { type: 'button', class: ['product', !image && 'jar', ending?.state].filter(Boolean).join(' '), 'aria-label': ending ? `${name}. ${ending.text}` : name, onClick: () => open(name) }, image && h('img', { src: image, alt: '' }), h('span', {}, name));
}

// Bottles and jars stand on the door
const ON_DOOR = [/^(משקה|חלב|מיץ|מי|יין) /, /^(רוטב|חרדל|מיונז|קטשופ|מייפל|ריבה|ריבת|מלפפון חמוץ|מלפפונים חמוצים)/];
const DOOR = ['door-1', 'door-2', 'door-3', 'door-4'];
// The rest stands inside in this order, so meat is below the vegetables
const INSIDE = ['מקרר וביצים', 'ירקות ופירות', 'בשר ודגים'];

// cooked, thawed, frozen: boxes with a date. cold, icy: names of groceries in the fridge and in the freezer.
// The cooked food is on top and what was thawed is at the bottom, away from it.
export function fridgePicture({ cooked, thawed, frozen, cold, icy }, groupOf, viewBox, openProduct, stateOf, openAll) {
  const view = (item) => (typeof item === 'string' ? product(item, openProduct, stateOf(item)) : viewBox(item));
  const shelves = (name, list, rows, inRow, emptyText) => {
    const cells = place(list, rows.length * inRow, view, () => openAll(name, list, view));
    return rows.map((row, index) => h('div', { class: `kitchen-shelf in-row-${inRow} ${row}` },
      index === 0 && !list.length && emptyText ? h('p', { class: 'shelf-note' }, emptyText) : cells.slice(index * inRow, (index + 1) * inRow)));
  };

  const onDoor = ON_DOOR.flatMap((words) => picturesFirst(cold.filter((name) => words.test(name)))).slice(0, DOOR.length);
  const order = (name) => (INSIDE.indexOf(groupOf(name)) + INSIDE.length) % INSIDE.length;
  const inside = picturesFirst(cold.filter((name) => !onDoor.includes(name))).sort((a, b) => order(a) - order(b));

  const rows = ['shelf-1', 'shelf-2', 'shelf-3', ...(thawed.length ? [] : ['shelf-4'])];
  const cookedRows = Math.min(Math.max(1, Math.ceil(cooked.length / 4)), inside.length ? 2 : 3);
  const isEmpty = !cooked.length && !thawed.length && !cold.length;
  return picture(0,
    shelves('מבושל', cooked, rows.slice(0, cookedRows), 4, isEmpty && 'המקרר ריק'),
    shelves('במקרר', inside, rows.slice(cookedRows), IN_ROW),
    thawed.length > 0 && [shelves('הופשר', thawed, ['shelf-4'], 4), h('p', { class: 'thawed-name' }, 'הופשר')],
    shelves('דלת המקרר', onDoor, DOOR, 1),
    shelves('מקפיא', [...frozen, ...picturesFirst(icy)], ['drawer-1', 'drawer-2'], 3, 'המקפיא ריק'));
}

export const pantryShelves = (names, groupOf) => PANTRY.map(({ name, rows, groups }) => ({
  name, rows, items: picturesFirst(names.filter((item) => groups.includes(groupOf(item)))),
}));

// count: how many groceries there are in the whole house
export function pantryPicture(shelves, count, openProduct, openAll, stateOf) {
  return picture(1, shelves.map(({ rows, items }) => {
    const cells = place(items, rows.length * IN_ROW, (item) => product(item, openProduct, stateOf(item)), openAll);
    return rows.map((row, index) => h('div', { class: `kitchen-shelf in-row-${IN_ROW} ${row}` }, cells.slice(index * IN_ROW, (index + 1) * IN_ROW)));
  }),
  h('button', { type: 'button', class: 'all-groceries', disabled: !count, onClick: openAll }, count ? `כל מה שיש בבית (${count})` : 'עוד לא רשום מה יש בבית'));
}

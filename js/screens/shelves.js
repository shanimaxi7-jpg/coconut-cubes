// The pictures of my kitchen: two pages to swipe between, with the food and the groceries on the shelves
import { groceryPicture } from '../food-pictures.js';
import { h, icon } from '../ui.js';

const PLACES = [
  { name: 'מקרר ומקפיא', image: 'images/kitchen/fridge.webp', size: [900, 1350] },
  { name: 'ארון', image: 'images/kitchen/cupboard.webp', size: [900, 1350] },
];

// From the top shelf to the bottom one, with the topics of the shopping list that stand on each
const CUPBOARD = [
  { name: 'שמנים, רטבים ותבלינים', rows: ['shelf-1'], groups: ['שמנים, רטבים ותבלינים'] },
  { name: 'שימורים ויבשים', rows: ['shelf-2', 'shelf-3'], groups: ['שימורים ומוצרים יבשים'] },
  { name: 'לחם ושונות', rows: ['shelf-4'], groups: ['לחם ומאפים', 'ניקיון ובית', 'שונות'] },
  { name: 'ירקות, פירות ועוד', rows: ['shelf-5'], groups: ['ירקות ופירות', 'בשר ודגים', 'מקרר וביצים', 'קפואים'] },
];

// These stand on the shelves of the fridge, in this order, and all the rest on its door
const NOT_ON_DOOR = ['ירקות ופירות', 'בשר ודגים'];

// contents: the element of each page. They are filled again on every change, and the page that is shown stays.
export function kitchenPages(contents, onShow) {
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const tabs = PLACES.map(({ name }, index) => h('button', { type: 'button', class: 'kitchen-tab', 'aria-pressed': String(index === 0), onClick: () => goTo(index) }, name));
  // In Hebrew the second page is on the left, and there the position is negative
  const goTo = (index) => track.scrollTo({ left: -index * track.clientWidth, behavior: calm.matches ? 'auto' : 'smooth' });
  const arrow = (index, style) => h('button', { type: 'button', class: `page-arrow ${style}`, hidden: index === 0, 'aria-label': `מעבר אל ${PLACES[index].name}`, onClick: () => goTo(index) }, h('span', {}, icon('chevron')));
  const [next, back] = [arrow(1, 'to-next'), arrow(0, 'to-back')];
  const track = h('div', { class: 'kitchen-pages', onScroll: () => {
    const shown = Math.round(Math.abs(track.scrollLeft) / track.clientWidth);
    onShow(shown);
    next.hidden = shown === 1;
    back.hidden = shown === 0;
    tabs.forEach((tab, index) => tab.setAttribute('aria-pressed', String(index === shown)));
  } }, contents.map((content, index) => h('section', { 'aria-label': PLACES[index].name }, content)));
  return [h('div', { class: 'kitchen-tabs', role: 'group', 'aria-label': 'מה להציג' }, tabs), h('div', { class: 'kitchen-view' }, track, next, back)];
}

function picture(index, ...content) {
  const { image, size: [width, height] } = PLACES[index];
  return h('div', { class: `kitchen-picture ${index ? 'cupboard' : 'fridge'}` }, h('img', { src: image, alt: '', width, height }), content);
}

// When there is no place for all, the last place opens the rest
function place(list, room, view, openAll) {
  if (list.length <= room) return list.map(view);
  const shown = list.slice(0, room - 1);
  const hidden = list.length - shown.length;
  return [...shown.map(view), h('button', { type: 'button', class: 'more-food', 'aria-label': `עוד ${hidden}, הצגת הכול`, onClick: openAll }, `עוד ${hidden}`)];
}

// Products with a picture come first, so they are the ones that stand on the shelf
const picturesFirst = (names) => [...names].sort((a, b) => Boolean(groceryPicture(b)) - Boolean(groceryPicture(a)));

function product(name, open) {
  const image = groceryPicture(name);
  return h('button', { type: 'button', class: 'product', 'aria-label': name, onClick: () => open(name) }, image && h('img', { src: image, alt: '' }), h('span', {}, name));
}

// cooked, thawed, frozen: boxes with a date. cold, icy: names of groceries in the fridge and in the freezer.
// The cooked food is on top and what was thawed is at the bottom, away from it. Groceries fill the door
// first, and then the shelves that are left.
export function fridgePicture({ cooked, thawed, frozen, cold, icy }, groupOf, viewBox, openProduct, openAll) {
  const view = (item) => (typeof item === 'string' ? product(item, openProduct) : viewBox(item));
  const shelves = (name, list, rows, style, emptyText) => {
    const inRow = style === 'small' ? 4 : 2;
    const cells = place(list, rows.length * inRow, view, () => openAll(name, list, view));
    return rows.map((row, index) => h('div', { class: `kitchen-shelf ${row} ${style}` },
      index === 0 && !list.length && emptyText ? h('p', { class: 'shelf-note' }, emptyText) : cells.slice(index * inRow, (index + 1) * inRow)));
  };

  const DOOR = ['door-1', 'door-2', 'door-3', 'door-4'];
  const forDoor = picturesFirst(cold.filter((name) => !NOT_ON_DOOR.includes(groupOf(name))));
  const onDoor = forDoor.slice(0, DOOR.length * 2);
  // Meat is last, so it is below the vegetables
  const inside = [...forDoor.slice(onDoor.length), ...NOT_ON_DOOR.flatMap((group) => picturesFirst(cold.filter((name) => groupOf(name) === group)))];

  const rows = ['shelf-1', 'shelf-2', 'shelf-3', ...(thawed.length ? [] : ['shelf-4'])];
  const needed = Math.max(1, Math.ceil(cooked.length / 2));
  // Groceries always keep one shelf, and two when nothing was thawed
  const cookedRows = Math.min(needed, inside.length ? 2 : 3);
  const isEmpty = !cooked.length && !thawed.length && !cold.length;
  return picture(0,
    h('h2', { class: 'fridge-title' }, 'מקרר'),
    shelves('מבושל', cooked, rows.slice(0, cookedRows), '', isEmpty && 'המקרר ריק'),
    shelves('ירקות, פירות ועוד', inside, rows.slice(cookedRows), 'small'),
    shelves('הופשר', thawed, ['shelf-4'].filter(() => thawed.length), ''),
    thawed.length > 0 && h('p', { class: 'shelf-name thawed-name' }, 'הופשר'),
    shelves('דלת המקרר', onDoor, DOOR, 'door'),
    h('h2', { class: 'freezer-title' }, 'מקפיא'),
    shelves('מקפיא', [...frozen, ...picturesFirst(icy)], ['drawer-1', 'drawer-2'], '', 'המקפיא ריק'));
}

export const cupboardShelves = (names, groupOf) => CUPBOARD.map(({ name, rows, groups }) => ({
  name, rows, items: picturesFirst(names.filter((item) => groups.includes(groupOf(item)))),
}));

// count: how many groceries there are in the whole house
export function cupboardPicture(shelves, count, openProduct, openAll) {
  return picture(1, shelves.map(({ name, rows, items }) => {
    const cells = place(items, rows.length * 4, (item) => product(item, openProduct), openAll);
    return rows.map((row, index) => h('div', { class: `kitchen-shelf ${row}` },
      index === 0 && h('h2', { class: 'shelf-name' }, name), cells.slice(index * 4, (index + 1) * 4)));
  }),
  h('button', { type: 'button', class: 'all-groceries', disabled: !count, onClick: openAll }, count ? `כל מה שיש בבית (${count})` : 'עוד לא רשום מה יש בבית'));
}

// The pictures of my kitchen: two pages to swipe between, with the food and the groceries on the shelves
import { groceryPicture } from '../food-pictures.js';
import { h, icon } from '../ui.js';

const PLACES = [
  { name: 'מקרר ומקפיא', image: 'images/kitchen/fridge.webp', size: [680, 1270] },
  { name: 'ארון', image: 'images/kitchen/cupboard.webp', size: [752, 1259] },
];

// From the top shelf to the bottom one, with the topics of the shopping list that stand on each
const CUPBOARD = [
  { name: 'שמנים, רטבים ותבלינים', groups: ['שמנים, רטבים ותבלינים'] },
  { name: 'שימורים ויבשים', groups: ['שימורים ומוצרים יבשים'] },
  { name: 'לחם ושונות', groups: ['לחם ומאפים', 'ניקיון ובית', 'שונות'] },
  { name: 'ירקות ופירות', groups: ['ירקות ופירות'] },
  { name: 'בשר, ביצים וקפואים', groups: ['בשר ודגים', 'מקרר וביצים', 'קפואים'] },
];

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

// Two on a shelf. Food that was thawed has the bottom shelf, away from the cooked food.
export function fridgePicture({ cooked, thawed, frozen }, view, openAll) {
  const shelves = (name, list, rows, emptyText) => {
    const cells = place(list, rows.length * 2, view, () => openAll(name, list));
    return rows.map((row, index) => h('div', { class: `kitchen-shelf ${row}` },
      index === 0 && !list.length && emptyText ? h('p', { class: 'shelf-note' }, emptyText) : cells.slice(index * 2, index * 2 + 2)));
  };
  return picture(0,
    h('h2', { class: 'fridge-title' }, 'מקרר'),
    shelves('מבושל', cooked, ['shelf-1', 'shelf-2', 'shelf-3'], !thawed.length && 'המקרר ריק'),
    shelves('הופשר', thawed, ['shelf-4']),
    thawed.length > 0 && h('p', { class: 'shelf-name thawed-name' }, 'הופשר'),
    h('h2', { class: 'freezer-title' }, 'מקפיא'),
    shelves('מקפיא', frozen, ['drawer-1', 'drawer-2'], 'המקפיא ריק'));
}

// Products with a picture come first, so they are the ones that stand on the shelf
export const cupboardShelves = (names, groupOf) => CUPBOARD.map(({ name, groups }) => ({
  name,
  items: names.filter((item) => groups.includes(groupOf(item))).sort((a, b) => Boolean(groceryPicture(b)) - Boolean(groceryPicture(a))),
}));

export function cupboardPicture(shelves, openProduct, openAll) {
  const count = shelves.reduce((sum, { items }) => sum + items.length, 0);
  return picture(1, shelves.map(({ name, items }, index) => h('div', { class: `kitchen-shelf shelf-${index + 1}` },
    h('h2', { class: 'shelf-name' }, name),
    place(items, 4, (item) => {
      const image = groceryPicture(item);
      return h('button', { type: 'button', class: 'product', 'aria-label': item, onClick: () => openProduct(item) }, image && h('img', { src: image, alt: '' }), h('span', {}, item));
    }, openAll))),
  h('button', { type: 'button', class: 'all-groceries', disabled: !count, onClick: openAll }, count ? `כל מה שיש בבית (${count})` : 'עוד לא רשום מה יש בבית'));
}

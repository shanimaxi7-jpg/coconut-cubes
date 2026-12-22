// How a meal looks: shared by the menu, the suggestions and the chat
import { h } from './ui.js';

export const nutrition = ({ calories, protein }) => `${calories.toLocaleString('he-IL')} קלוריות · ${protein} גרם חלבון`;

export const amountText = ({ item, amount, unit }) => (unit === 'יחידה' ? `${amount} ${item}` : `${amount} ${unit} ${item}`);

export const recipe = (meal) => [
  h('p', {}, `${nutrition(meal)} `, h('span', { class: 'tag' }, 'הערכה')),
  h('h3', {}, 'מצרכים למנה'),
  h('ul', { class: 'list' }, meal.ingredients.map((ingredient) => h('li', {}, amountText(ingredient)))),
  h('h3', {}, 'הוראות הכנה'),
  h('ol', { class: 'list' }, meal.steps.map((step) => h('li', {}, step))),
];

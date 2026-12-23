// The four parts of the food screens: the menu, the fridge, the pantry and the shopping list
import { tabs } from '../ui.js';

const PARTS = [{ id: 'menu', name: 'תפריט' }, { id: 'kitchen', name: 'מקרר' }, { id: 'pantry', name: 'מזווה' }, { id: 'shopping', name: 'קניות' }];

export const foodTabs = (chosen, onPick = (id) => { location.hash = id; }) => tabs('תזונה', PARTS, chosen, onPick);

// A meal that was written and not saved yet. It is kept on this phone only, so closing the panel or the app never loses it.
import { storeName } from './account.js';
import { addDays, today } from './calc.js';

const STORE = storeName('unsaved-meal');

export const keepUnsaved = (meal) => { try { localStorage.setItem(STORE, JSON.stringify(meal)); } catch { /* only until the panel closes */ } };
export const forgetUnsaved = () => { try { localStorage.removeItem(STORE); } catch { /* nothing was kept */ } };

// { id, date, slot, text, items, place, source, estimated, photoPath, time }. One from before yesterday is not asked about any more.
export function unsavedMeal() {
  try {
    const meal = JSON.parse(localStorage.getItem(STORE));
    return meal && meal.date >= addDays(today(), -1) ? meal : null;
  } catch {
    return null;
  }
}

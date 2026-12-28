// Calories that were typed by hand get their protein by themselves. The typed calories never change, and protein
// that was typed too stays as it is. An empty protein field means "work it out". Used in every form that has both.
import { askAi } from './ai.js';
import { sumItems } from './calc.js';
import { readNumber } from './ui.js';

// How long after the last letter it starts
const PAUSE = 1200;
// How long a save waits for it
const PATIENCE = 12000;

// The estimate can have another amount in mind, so its protein follows the typed calories. A gram of protein has 4 calories.
export function proteinFor(calories, estimate) {
  const grams = estimate.calories > 0 ? (estimate.protein * calories) / estimate.calories : estimate.protein;
  return Math.round(Math.min(grams, calories / 4));
}

// food: gives the food in words. from: { calories, protein } that the numbers follow, or null. isOwn: the protein was typed.
// say: shows a short note. onFill: called after the protein was worked out.
export function autoProtein({ food, calories, protein, from = null, isOwn = false, say, onFill = () => {} }) {
  let own = isOwn;
  let basis = from;
  // Every change makes the answer that is on its way too old
  let run = 0;
  let pending = null;
  let timer;

  const isMissing = () => !own && readNumber(calories) > 0 && readNumber(protein) === null;
  const stop = () => {
    run += 1;
    pending = null;
    clearTimeout(timer);
  };
  const schedule = () => {
    clearTimeout(timer);
    if (isMissing() && food()) timer = setTimeout(fill, PAUSE);
  };

  const ask = async () => {
    const mine = run;
    const amount = readNumber(calories);
    say('רגע, מחשב את החלבון...');
    try {
      const result = await askAi('estimate_text', { text: `${food()}, ${amount} קלוריות`, clarification: null, no_question: true });
      if (mine !== run) return;
      if (!result.items?.length) throw new Error('no numbers');
      const value = proteinFor(amount, sumItems(result.items));
      protein.value = String(value);
      basis = { calories: amount, protein: value };
      say('החלבון חושב לפי הקלוריות שכתבת.');
      onFill();
    } catch (error) {
      if (mine !== run) return;
      console.error(error);
      say('החלבון לא חושב. אפשר לכתוב אותו, או לשמור בלעדיו.');
    } finally {
      if (mine === run) pending = null;
    }
  };
  function fill() {
    clearTimeout(timer);
    if (!pending && isMissing() && food()) pending = ask();
    return pending;
  }

  return {
    stop, schedule, fill, isMissing,
    isOwn: () => own,
    // Other numbers came in, such as a new estimate
    set: (values, ownNow = false) => { stop(); basis = values; own = ownNow; },
    caloriesTyped: () => {
      stop();
      if (own) return;
      const value = readNumber(calories);
      protein.value = value === 0 ? '0' : value > 0 && basis?.calories > 0 ? String(proteinFor(value, basis)) : '';
      schedule();
    },
    proteinTyped: () => { stop(); own = protein.value.trim() !== ''; schedule(); },
    // Another food with the same typed calories
    foodTyped: () => {
      if (own || !(readNumber(calories) > 0)) return;
      stop();
      basis = null;
      protein.value = '';
      schedule();
    },
    // Before saving. A missing protein is never a reason not to save. Returns whether it is there.
    settle: async () => {
      await Promise.race([fill(), new Promise((resolve) => { setTimeout(resolve, PATIENCE); })]);
      if (isMissing()) stop();
      return !isMissing();
    },
  };
}

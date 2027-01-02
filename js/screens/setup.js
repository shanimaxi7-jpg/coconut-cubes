// The first screen of a new account: it turns a few answers into targets, a menu and a workout plan.
// Everything here can be changed later inside the app. The height and the age are not saved.
import { addDays, round1, today, weekStart } from '../calc.js';
import { changeDiet, rebuildMenu, saveProfile, saveWeight } from '../data.js';
import { busy, checkbox, field, h, numberInput, readNumber, saveFailed } from '../ui.js';
import { choice } from './edit-workout.js';

const DIETS = [{ id: null, name: 'אוכלת הכול' }, { id: 'no_meat', name: 'בלי בשר ועוף' }, { id: 'vegetarian', name: 'צמחונית' }];

// Also in the settings
export function dietFields({ diet = null, eats_dairy: dairy = false } = {}) {
  let chosen = diet;
  const box = checkbox('אני אוכלת מוצרי חלב', dairy, () => {});
  return {
    view: h('div', { class: 'stack small-gap' }, choice('מה אני אוכלת', DIETS, (id) => { chosen = id; }, chosen),
      h('label', { class: 'line' }, box, h('span', {}, 'אני אוכלת מוצרי חלב'))),
    read: () => ({ diet: chosen, eats_dairy: box.checked }),
  };
}

// ---- The calories ----

const ACTIVITY = [{ id: 1.35, name: 'מעט' }, { id: 1.5, name: 'בינוני' }, { id: 1.65, name: 'הרבה' }];
const LOSS = 400;
const LOWEST = 1200;
const WEEKS = 8;
const HEALTHY_BMI = 18.5;
const PROTEIN_PER_KG = 1.5;

// Mifflin-St Jeor. Never under what the body needs at rest.
export function suggestCalories({ weight, height, age, activity, isLosing }) {
  const atRest = 10 * weight + 6.25 * height - 5 * age - 161;
  const daily = atRest * activity;
  return Math.round(Math.max(LOWEST, isLosing ? Math.max(atRest, daily - LOSS) : daily) / 10) * 10;
}

// ---- The workouts ----

const WORKOUTS = [{ id: 'three', name: '3 כוח + 2 הליכות' }, { id: 'two', name: '2 כוח + 3 הליכות' }, { id: 'walks', name: 'רק הליכות' }, { id: 'none', name: 'אבנה לבד' }];
const WEEKS_OF = { three: 'swswsrr', two: 'swwswrr', walks: 'wwrwwrr', none: 'rrrrrrr' };
const REST = { type: 'rest', title: 'מנוחה' };
const DAYS = { s: { type: 'strength', title: 'אימון כוח' }, w: { type: 'walk', title: 'הליכה', walk: { minutes: 30 } }, r: REST };

export const starterPlan = (id, { lower, upper }) => ({
  days: [...WEEKS_OF[id]].map((letter) => structuredClone(DAYS[letter])),
  rotation: { start: weekStart(today()), workouts: [lower, upper] },
});

// ---- The form ----

export function renderSetup(onDone) {
  const weight = numberInput(null, { min: '30', max: '250', required: true });
  const target = numberInput(null, { min: '30', max: '250', required: true });
  const height = numberInput(null, { min: '120', max: '220', required: true });
  const age = numberInput(null, { min: '18', max: '100', step: '1', required: true });
  const calories = numberInput(null, { min: String(LOWEST), max: '5000', step: '1', required: true });
  const foodRules = h('textarea', { rows: '2', maxlength: '600', placeholder: 'למשל: אלרגית לאגוזים, לא אוהבת דגים' });
  const diet = dietFields();
  let activity = 1.35;
  let workouts = 'three';
  let isTyped = false;

  const fill = () => {
    const values = { weight: readNumber(weight), height: readNumber(height), age: readNumber(age), activity };
    const goal = readNumber(target);
    target.setCustomValidity(goal && values.height && goal < HEALTHY_BMI * (values.height / 100) ** 2 ? 'היעד הזה נמוך מהטווח הבריא לגובה שלך.' : '');
    if (isTyped || ![weight, height, age].every((input) => input.value && input.validity.valid) || !goal) return;
    calories.value = String(suggestCalories({ ...values, isLosing: goal < values.weight }));
  };
  for (const input of [weight, target, height, age]) input.addEventListener('input', fill);
  calories.addEventListener('input', () => { isTyped = calories.value.trim() !== ''; });

  const button = h('button', { type: 'submit', class: 'btn' }, 'מתחילים');
  const submit = (event) => {
    event.preventDefault();
    busy(button, async () => {
      const [start, goal] = [readNumber(weight), readNumber(target)];
      const protein = Math.round(start * PROTEIN_PER_KG);
      try {
        const response = await fetch('data/starter-plan.json');
        if (!response.ok) throw new Error(`starter-plan.json: ${response.status}`);
        const plan = starterPlan(workouts, await response.json());
        await saveWeight(today(), start);
        await saveProfile({
          calorie_target: Math.round(readNumber(calories)), protein_target: protein, protein_per_kg: PROTEIN_PER_KG,
          target_weight: goal, loss_goal: goal < start ? round1(start - goal) : null,
          start_date: today(), target_date: addDays(today(), WEEKS * 7),
          food_rules: foodRules.value.trim() || null, workout_plan: plan,
        });
        await changeDiet(diet.read());
        await rebuildMenu();
        // The starting weight comes last, because without it this screen opens again
        await saveProfile({ start_weight: start });
        onDone();
      } catch (error) {
        console.error(error);
        saveFailed('ההתחלה');
      }
    });
  };

  return h('form', { class: 'stack', onSubmit: submit },
    h('section', { class: 'card stack' }, h('h2', {}, 'כמה פרטים להתחלה'),
      h('p', { class: 'small' }, 'את הכול אפשר לשנות אחר כך. הגובה והגיל משמשים רק לחישוב ולא נשמרים.'),
      h('div', { class: 'two' }, field('משקל היום (ק"ג)', weight), field('משקל יעד (ק"ג)', target), field('גובה (ס"מ)', height), field('גיל', age)),
      h('span', {}, 'כמה את זזה ביום רגיל?'), choice('כמה את זזה', ACTIVITY, (id) => { activity = id; fill(); }, activity),
      field('קלוריות ליום', calories, 'ההצעה היא הערכה. בהיריון, בהנקה או במצב רפואי כדאי לקבוע את היעד עם איש מקצוע.')),
    h('section', { class: 'card stack' }, h('h2', {}, 'מה את אוכלת?'), diet.view, field('עוד משהו שחשוב לדעת (לא חובה)', foodRules)),
    h('section', { class: 'card stack' }, h('h2', {}, 'אימונים'), choice('איזו תוכנית', WORKOUTS, (id) => { workouts = id; }, workouts),
      h('small', {}, 'אימוני הכוח מתאימים לחדר כושר. את הימים ואת התרגילים עורכים במסך האימונים.')),
    button);
}

// The meals that the menu is built from: adding, changing and deleting them, and a new menu
import { autoProtein } from '../auto-protein.js';
import { SLOTS, boxesOfMeal } from '../calc.js';
import { deleteMeal, rebuildMenu, saveMeal, state } from '../data.js';
import { amountText, nutrition } from '../meal-view.js';
import { busy, field, h, icon, numberInput, openLive, openSheet, readNumber, saveFailed, tabs, toast } from '../ui.js';

const UNITS = ['גרם', 'מ"ל', 'יחידה', 'כפית', 'כף', 'פרוסה'];

// "200 גרם אורז" is an ingredient with an amount, and so is "2 ביצים". A line without a number is one of it.
export function readIngredient(line) {
  const [, number, rest] = /^(\d+(?:[.,]\d+)?)\s+(.+)$/.exec(line.trim()) ?? [null, '1', line.trim()];
  const unit = UNITS.find((name) => rest.startsWith(`${name} `));
  return { item: unit ? rest.slice(unit.length).trim() : rest, amount: Number(number.replace(',', '.')), unit: unit ?? 'יחידה' };
}
const linesOf = (text) => text.split('\n').map((line) => line.trim()).filter(Boolean);

// draw: of the screen under the panel
export function openMealBank(draw) {
  let slot = 'breakfast';
  const again = async () => { refresh(); await draw(); };
  const refresh = openLive('הארוחות והתפריט שלי', () => {
    const meals = state.meals.filter((meal) => meal.meal_type === slot && !boxesOfMeal(meal).length);
    return [
      h('p', { class: 'small' }, 'מהארוחות האלה נבנה התפריט של כל שבוע. ארוחה אחת ביום אחד מחליפים בתפריט עצמו, ב"להחליף".'),
      h('button', { type: 'button', class: 'btn second', onClick: () => openRebuild(again) }, 'לבנות לי תפריט חדש'),
      tabs('סוג הארוחה', SLOTS, slot, (id) => { slot = id; refresh(); }),
      h('button', { type: 'button', class: 'btn', onClick: () => openForm(null, slot, again) }, icon('plus'), 'ארוחה חדשה'),
      h('ul', { class: 'rows' }, meals.map((meal) => h('li', {}, h('button', { type: 'button', class: 'meal-name', 'aria-label': `${meal.name}. עריכה`, onClick: () => openForm(meal, slot, again) },
        h('span', { class: 'strong' }, meal.name), h('small', {}, nutrition(meal))), icon('chevron')))),
    ];
  });
}

function openRebuild(again) {
  const button = h('button', { type: 'button', class: 'btn', onClick: () => busy(button, async () => {
    try {
      await rebuildMenu();
      dialog.close();
      toast('התפריט נבנה מחדש ✓');
      await again();
    } catch (error) {
      console.error(error);
      saveFailed('התפריט');
    }
  }) }, 'לבנות תפריט חדש');
  const dialog = openSheet('לבנות תפריט חדש?', h('div', { class: 'stack' },
    h('p', {}, `התפריט של היום והלאה יוחלף, גם ארוחות שבחרת. הוא ייבנה לפי ${state.profile.calorie_target.toLocaleString('he-IL')} קלוריות ביום, וזה היעד שבהגדרות.`),
    button, h('button', { type: 'button', class: 'btn cancel', onClick: () => dialog.close() }, 'ביטול')));
}

function openForm(meal, slot, again) {
  const name = h('input', { type: 'text', maxlength: '80', required: true, placeholder: 'למשל: סלט קינואה עם ביצה' });
  name.value = meal?.name ?? '';
  const calories = numberInput(meal?.calories ?? null, { min: '1', max: '3000', step: '1', required: true });
  const protein = numberInput(meal?.protein ?? null, { max: '300', step: '1' });
  const ingredients = h('textarea', { rows: '4', maxlength: '1500', placeholder: '80 גרם קינואה\n2 ביצה\n1 כף שמן זית' });
  const before = (meal?.ingredients ?? []).map(amountText).join('\n');
  ingredients.value = before;
  const steps = h('textarea', { rows: '3', maxlength: '2000' });
  steps.value = (meal?.steps ?? []).join('\n');
  const note = h('p', { class: 'small', 'aria-live': 'polite' });
  const auto = autoProtein({ food: () => name.value.trim(), calories, protein, from: meal, say: (text) => { note.textContent = text; } });
  if (!meal) name.addEventListener('input', auto.foodTyped);
  calories.addEventListener('input', auto.caloriesTyped);
  protein.addEventListener('input', auto.proteinTyped);

  const run = (button, action, message) => busy(button, async () => {
    try {
      if (await action() === false) { toast('זו הארוחה האחרונה מהסוג הזה, והתפריט צריך לפחות אחת.', true); return; }
      dialog.close();
      toast(message);
      await again();
    } catch (error) {
      console.error(error);
      saveFailed('הארוחה');
    }
  });
  const button = h('button', { type: 'submit', class: 'btn' }, 'שמירה');
  const submit = (event) => {
    event.preventDefault();
    if (!name.value.trim()) { name.value = ''; name.reportValidity(); return; }
    run(button, async () => {
      await auto.settle();
      await saveMeal(meal?.id ?? null, {
        name: name.value.trim(), calories: Math.round(readNumber(calories)), protein: Math.round(readNumber(protein) ?? 0), meal_type: meal?.meal_type ?? slot,
        // What was not changed stays exactly as it was
        ingredients: meal && ingredients.value === before ? meal.ingredients : linesOf(ingredients.value).map(readIngredient),
        steps: linesOf(steps.value), tags: meal?.tags ?? [],
      });
    }, 'נשמר ✓');
  };
  const remove = meal && h('button', { type: 'button', class: 'btn cancel', onClick: () => run(remove, () => deleteMeal(meal), `${meal.name} נמחקה ✓`) }, 'מחיקת הארוחה');
  const dialog = openSheet(meal ? 'עריכת ארוחה' : `ארוחת ${SLOTS.find(({ id }) => id === slot).name} חדשה`, h('form', { class: 'stack', onSubmit: submit },
    field('שם', name), h('div', { class: 'two' }, field('קלוריות', calories), field('חלבון (ג׳)', protein)), note,
    field('מצרכים למנה (לא חובה)', ingredients, 'שורה לכל מצרך, עם כמות בהתחלה. מהם נבנית רשימת הקניות.'),
    field('הוראות הכנה (לא חובה)', steps), button, remove));
}

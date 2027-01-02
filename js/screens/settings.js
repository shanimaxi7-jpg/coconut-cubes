import { supabase } from '../supabase.js';
import { goalsAfterStartChange, today } from '../calc.js';
import { changeDiet, currentWeight, rebuildMenu, saveProfile, saveWeight, state, syncGoal, weights } from '../data.js';
import { busy, field, h, numberInput, openSheet, readNumber, redraw, saveFailed, screenHead, toast } from '../ui.js';
import { dietFields } from './setup.js';
import { forgetUnsaved } from '../unsaved.js';

// The menu of the coming days was built for the old target
function offerNewMenu() {
  const button = h('button', { type: 'button', class: 'btn', onClick: () => busy(button, async () => {
    try {
      await rebuildMenu();
      dialog.close();
      toast('התפריט נבנה מחדש ✓');
    } catch (error) {
      console.error(error);
      saveFailed('התפריט');
    }
  }) }, 'לבנות תפריט חדש');
  const dialog = openSheet('לעדכן גם את התפריט?', h('div', { class: 'stack' },
    h('p', {}, 'היעד השתנה. תפריט חדש יתאים לו, ויחליף את הארוחות מהיום והלאה, גם כאלה שבחרת.'),
    button, h('button', { type: 'button', class: 'btn cancel', onClick: () => dialog.close() }, 'להשאיר את התפריט')));
}

export async function renderSettings() {
  const screen = h('div', { class: 'screen' });

  const draw = () => {
    const { profile } = state;
    const weightNow = currentWeight();
    const calories = numberInput(profile.calorie_target, { min: '800', max: '5000', step: '1', required: true });
    const targetWeight = numberInput(profile.target_weight, { min: '30', max: '250', required: true });
    const targetDate = h('input', { type: 'date', required: true });
    targetDate.value = profile.target_date;
    const startDate = h('input', { type: 'date', required: true });
    startDate.value = profile.start_date ?? '';
    const protein = numberInput(profile.protein_target, { min: '1', max: '400', step: '1', required: true });
    const startWeight = numberInput(profile.start_weight, { min: '30', max: '250', required: true });
    const current = numberInput(weightNow, { min: '30', max: '250', required: true });
    const foodRules = h('textarea', { rows: '3', maxlength: '600', placeholder: 'למשל: בלי קטניות, אוהבת שייקים' });
    foodRules.value = profile.food_rules ?? '';
    const diet = dietFields(profile);
    const button = h('button', { type: 'submit', class: 'btn' }, 'שמור');

    const save = (event) => {
      event.preventDefault();
      busy(button, async () => {
        const changes = {
          calorie_target: readNumber(calories), target_weight: readNumber(targetWeight), target_date: targetDate.value, start_date: startDate.value,
          protein_target: readNumber(protein), start_weight: readNumber(startWeight),
          food_rules: foodRules.value.trim() || null,
        };
        if (changes.start_weight !== profile.start_weight) {
          const updated = goalsAfterStartChange(profile, changes.start_weight);
          if (changes.target_weight === profile.target_weight) changes.target_weight = updated.target_weight;
          if (changes.protein_target === profile.protein_target) changes.protein_target = updated.protein_target;
        }
        try {
          // The first weigh-in is the starting weight, so correcting one corrects the other
          const [first] = weights();
          if (first && first.weight === profile.start_weight && changes.start_weight !== profile.start_weight) await saveWeight(first.date, changes.start_weight);
          await saveProfile(changes);
          await syncGoal();
          if (readNumber(current) !== weightNow) await saveWeight(today(), readNumber(current));
          const eats = diet.read();
          const isNewDiet = eats.diet !== profile.diet;
          if (isNewDiet || eats.eats_dairy !== profile.eats_dairy) await changeDiet(eats);
          if (isNewDiet) await rebuildMenu();
          draw();
          toast(isNewDiet ? 'נשמר ✓ והתפריט נבנה מחדש' : 'נשמר ✓');
          if (!isNewDiet && changes.calorie_target !== profile.calorie_target) offerNewMenu();
        } catch (error) {
          console.error(error);
          saveFailed();
        }
      });
    };

    redraw(screen,
      screenHead('יעדים והגדרות'),
      h('form', { class: 'stack', onSubmit: save },
        h('section', { class: 'card stack' }, h('h2', {}, 'היעדים שלי'),
          h('div', { class: 'two' }, field('קלוריות ליום', calories), field('חלבון ליום (גרם)', protein), field('יעד משקל (ק"ג)', targetWeight), field('תאריך יעד', targetDate), field('תאריך התחלה', startDate))),
        h('section', { class: 'card stack' }, h('h2', {}, 'משקלים'),
          h('div', { class: 'two' }, field('משקל התחלתי (ק"ג)', startWeight), field('משקל נוכחי (ק"ג)', current)),
          h('small', {}, 'שינוי במשקל הנוכחי נרשם כשקילה של היום. שינוי במשקל ההתחלתי מחשב מחדש את יעד המשקל והחלבון, אלא אם שינית אותם בעצמך.')),
        h('section', { class: 'card stack' }, h('h2', {}, 'העדפות אוכל'), diet.view,
          field('מה ה-AI צריך לדעת כשהוא מציע אוכל', foodRules, 'כאן אפשר להוסיף מה עוד לא מתאים לך, למשל אלרגיה.')),
        h('div', {}, button)),
      h('div', {}, h('button', { type: 'button', class: 'btn second', onClick: () => { forgetUnsaved(); supabase.auth.signOut({ scope: 'local' }); } }, 'יציאה')));
  };

  draw();
  return screen;
}

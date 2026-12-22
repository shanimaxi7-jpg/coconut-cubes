// "I feel like something sweet": one idea that fits what is left today
import { dayTotals, sweetFromBank } from '../calc.js';
import { getDay, state, updateDay } from '../data.js';
import { askAi } from '../ai.js';
import { nutrition } from '../meal-view.js';
import { busy, h, openSheet, saveFailed, toast } from '../ui.js';

export async function openSweet(date, onSaved) {
  const body = h('div', { class: 'stack' }, h('p', { class: 'center', role: 'status' }, 'רגע, חושב...'));
  const dialog = openSheet('בא לי מתוק', body);
  const left = Math.round(state.profile.calorie_target - dayTotals((await getDay(date)).food_log).calories);

  let item = null;
  try {
    ({ item = null } = await askAi('sweet', {}));
  } catch {
    // The meal bank below also works without the AI
  }
  if (!item) {
    const meal = sweetFromBank(state.meals, left);
    if (meal) item = { name: meal.name, amount: 'מנה', calories: meal.calories, protein: meal.protein };
  }
  if (!item) {
    body.replaceChildren(h('p', {}, 'אין כרגע הצעה. אפשר לרשום מה אכלת דרך "ביניים".'));
    return;
  }

  const id = crypto.randomUUID();
  const button = h('button', { type: 'button', class: 'btn', onClick: () => busy(button, async () => {
    try {
      await updateDay(date, (day) => {
        day.food_log.push({
          id, slot: 'snack', source: 'text', place: 'home', estimated: true, photo_path: null, time: new Date().toISOString(), items: [item],
          free_meal: day.food_log.some((entry) => entry.slot === 'snack' && entry.free_meal),
        });
      });
      dialog.close();
      toast('נוסף ליום ✓');
      onSaved();
    } catch (error) {
      console.error(error);
      saveFailed();
    }
  }) }, 'הוספה ליום');
  body.replaceChildren(
    h('div', {}, h('h3', {}, item.name), item.amount && h('p', {}, item.amount),
      h('p', {}, `${nutrition(item)} `, h('span', { class: 'tag' }, 'הערכה'))),
    h('p', {}, item.calories <= left ? `נשארו לך היום ${left} קלוריות, וזה נכנס.` : 'זו האפשרות הקלה ביותר שיש לי. אם מתחשק לך, תיהני, ומחר ממשיכים כרגיל.'),
    h('div', { class: 'two' }, button, h('button', { type: 'button', class: 'btn cancel', onClick: () => dialog.close() }, 'ביטול')));
}

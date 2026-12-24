// The end of the day: confetti for a day that met the calories and the workout
import { addDays, coffeeRoom, dayResult, today } from '../calc.js';
import { confetti } from '../confetti.js';
import { getDay, state, updateDay } from '../data.js';
import { busy, h, saveFailed, toast } from '../ui.js';

const resultOf = (day) => dayResult(day, state.profile.calorie_target, state.profile.workout_plan, coffeeRoom(state.profile.drinks, day.food_log));

const celebrate = (date) => updateDay(date, (day) => { day.celebrated_at ??= new Date().toISOString(); });

// On a rest day there is no workout to mention
const praise = (day, when) => `כל הכבוד! ${when} עמדת ביעד הקלורי${day.workout?.type && day.workout.type !== 'rest' && !day.workout.skipped ? ' ובאימון' : ''}.`;

function resultText({ calories, difference, food, missing }) {
  const number = calories.toLocaleString('he-IL');
  const about = {
    met: `${number} קלוריות, בדיוק באזור של היעד.`,
    over: `${number} קלוריות, ${difference} מעל היעד. מחר ממשיכים כרגיל.`,
    under: `נרשמו ${number} קלוריות, ${-difference} פחות מהיעד. אולי משהו עוד לא נרשם?`,
    empty: 'עוד לא נרשם היום אוכל.',
  }[food];
  return `${about}${missing.length ? ` עוד לא סומן: ${missing.join(', ')}.` : ''}`;
}

let shown = null;

export function finishCard(day, draw) {
  const result = resultOf(day);
  const isDone = result.success && day.celebrated_at;
  const button = h('button', { type: 'button', class: 'btn second', onClick: () => busy(button, async () => {
    shown = day.date;
    if (result.success) {
      try {
        await celebrate(day.date);
      } catch (error) {
        console.error(error);
        saveFailed('סיום היום');
        return;
      }
      confetti();
      toast(praise(day, 'היום'));
    }
    await draw();
  }) }, 'סיימתי את היום');
  return h('section', { class: 'finish', 'aria-live': 'polite' },
    isDone ? h('p', { class: 'done' }, '✓ סיימת את היום, ועמדת ביעד') : [shown === day.date && h('p', {}, resultText(result)), button]);
}

// A good day that was not finished with the button is celebrated the next day, once
export async function celebrateYesterday() {
  const date = addDays(today(), -1);
  if (state.profile.start_date && date < state.profile.start_date) return;
  const day = await getDay(date);
  if (day.celebrated_at || !day.updated_at || !resultOf(day).success) return;
  await celebrate(date);
  confetti();
  toast(praise(day, 'אתמול'));
}

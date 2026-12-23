// The weights in the progress screen: what is lifted now, a graph, and every time it was done
import { shortDate, today } from '../calc.js';
import { performances } from '../coach.js';
import { chart } from '../chart.js';
import { state, updateDay } from '../data.js';
import { h, saveFailed } from '../ui.js';
import { adviceFor, exerciseInfo, exerciseNumbers, openExercise } from './exercise.js';

// The exercises of the plan first, and after them others that were done
function exerciseIds() {
  const { rotation, days } = state.profile.workout_plan;
  const plans = [...(rotation?.workouts ?? []), ...Object.values(days ?? {})];
  const planned = plans.flatMap((plan) => plan.exercises ?? []);
  const done = state.history.flatMap(({ workout }) => (workout?.exercises ?? []).filter((exercise) => exercise.done));
  return [...new Map([...planned, ...done].map((exercise) => [exercise.exercise_id, exercise])).values()];
}

export function strengthCards(draw) {
  const edit = (exercise) => openExercise(exercise, exercise.date, async (mutate) => {
    try {
      await updateDay(exercise.date, mutate);
      return true;
    } catch (error) {
      console.error(error);
      saveFailed();
      return false;
    } finally {
      draw();
    }
  });
  const all = exerciseIds().map((exercise) => ({ exercise, info: exerciseInfo(exercise), done: performances(state.history, exercise.exercise_id).filter(({ date }) => date <= today()) }));
  const missing = all.filter(({ info, done }) => !info.bodyweight && done.some(({ weight }) => weight === null));
  const shown = all.filter(({ info, done }) => done.some(({ weight }) => weight > 0) || (info.bodyweight && done.length));

  return [
    missing.length > 0 && h('section', { class: 'card' },
      h('h2', { class: 'h3' }, 'חסר משקל'), h('p', { class: 'small' }, 'סימנת את התרגילים האלה בלי משקל. לחיצה פותחת, ואפשר להשלים.'),
      h('ul', { class: 'rows' }, missing.flatMap(({ info, done }) => done.filter(({ weight }) => weight === null).slice(0, 3).map((exercise) => h('li', {},
        h('button', { type: 'button', class: 'meal-name', 'aria-label': `השלמת משקל: ${info.name}, ${shortDate(exercise.date)}`, onClick: () => edit(exercise) }, h('strong', {}, info.name), h('small', {}, `${shortDate(exercise.date)} · ${exerciseNumbers(exercise)}`)),
        h('span', { class: 'tag', 'aria-hidden': 'true' }, '+ משקל')))))),
    ...shown.map((item) => card(item, edit)),
    !missing.length && !shown.length && h('section', { class: 'card stack' }, h('h2', { class: 'h3' }, 'המשקלים שלי'),
      h('p', {}, 'כאן יופיעו המשקלים שלך, עם גרף לכל תרגיל. ממלאים אותם במסך האימונים, בלחיצה על התרגיל.')),
  ];
}

function card({ exercise, info, done }, edit) {
  const { advice } = adviceFor(exercise, null);
  const byReps = !done.some(({ weight }) => weight > 0);
  const list = byReps ? done : done.filter(({ weight }) => weight > 0);
  const unit = byReps ? 'חזרות' : 'ק"ג';
  const value = (item) => (byReps ? item.reps : item.weight);
  return h('section', { class: 'card stack small-gap' },
    h('div', { class: 'with-picture' }, info.image && h('img', { class: 'exercise-image', src: info.image, alt: '', loading: 'lazy' }),
      h('div', { class: 'grow' }, h('h2', { class: 'h3' }, info.name), h('strong', { class: 'middle-number' }, `${value(list[0])} ${unit}`),
        h('small', {}, `בפעם הבאה: ${byReps ? advice.reps : advice.weight} ${unit}. ${advice.reason}`))),
    list.length > 1 && chart(list.map((item) => ({ date: item.date, value: value(item) })).reverse(), { name: info.name, unit }),
    h('details', {}, h('summary', { class: 'small' }, `כל הפעמים (${done.length})`),
      h('ul', { class: 'rows' }, done.map((item) => h('li', {},
        h('button', { type: 'button', class: 'meal-name', 'aria-label': `תיקון: ${info.name}, ${shortDate(item.date)}`, onClick: () => edit(item) }, `${shortDate(item.date)}: ${exerciseNumbers(item)}`))))));
}

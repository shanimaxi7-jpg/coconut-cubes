// The weights in the progress screen: what is lifted now, a graph, and every time it was done
import { shortDate, today } from '../calc.js';
import { performances } from '../coach.js';
import { chart } from '../chart.js';
import { state, updateDay } from '../data.js';
import { h, icon, openFrom, openSheet, row, saveFailed } from '../ui.js';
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

  const missed = missing.flatMap(({ info, done }) => done.filter(({ weight }) => weight === null).slice(0, 3).map((exercise) => ({ info, exercise })));
  const openMissed = () => {
    const dialog = openSheet('חסר משקל', h('div', { class: 'stack' }, h('p', { class: 'small' }, 'סימנת את התרגילים האלה בלי משקל. לחיצה פותחת, ואפשר להשלים.'),
      h('div', { class: 'lines' }, missed.map(({ info, exercise }) => row({
        lead: picture(info), name: info.name, note: `${shortDate(exercise.date)} · ${exerciseNumbers(exercise)}`,
        label: `השלמת משקל: ${info.name}, ${shortDate(exercise.date)}`, onClick: () => { dialog.close(); openFrom(openMissed, () => edit(exercise)); },
      }, h('span', { class: 'tag', 'aria-hidden': 'true' }, '+ משקל'))))));
  };
  if (!missed.length && !shown.length) {
    return [h('section', { class: 'card stack' }, h('h2', { class: 'h3' }, 'המשקלים שלי'),
      h('p', {}, 'כאן יופיעו המשקלים שלך, עם גרף לכל תרגיל. ממלאים אותם במסך האימונים, בלחיצה על התרגיל.'))];
  }
  return [
    missed.length > 0 && h('button', { type: 'button', class: 'btn second', onClick: openMissed }, missed.length === 1 ? 'להשלים משקל לתרגיל אחד' : `להשלים משקל ל-${missed.length} תרגילים`),
    shown.length > 0 && h('section', { class: 'card lines' }, shown.map((item) => exerciseLine(item, edit))),
  ].filter(Boolean);
}

const picture = (info) => info.image && h('img', { src: info.image, alt: '', loading: 'lazy' });

// One row for each exercise. The graph, and every time it was done, open in a panel.
function exerciseLine({ exercise, info, done }, edit) {
  const { advice } = adviceFor(exercise, null);
  const byReps = !done.some(({ weight }) => weight > 0);
  const list = byReps ? done : done.filter(({ weight }) => weight > 0);
  const unit = byReps ? 'חזרות' : 'ק"ג';
  const value = (item) => (byReps ? item.reps : item.weight);
  const next = `בפעם הבאה: ${byReps ? advice.reps : advice.weight} ${unit}`;
  const open = () => {
    const dialog = openSheet(info.name, h('div', { class: 'stack' },
      h('p', {}, h('strong', {}, next), `. ${advice.reason}`),
      list.length > 1 && chart(list.map((item) => ({ date: item.date, value: value(item) })).reverse(), { name: info.name, unit }),
      h('ul', { class: 'rows' }, done.map((item) => h('li', {},
        h('button', { type: 'button', class: 'meal-name', 'aria-label': `תיקון: ${info.name}, ${shortDate(item.date)}`, onClick: () => { dialog.close(); openFrom(open, () => edit(item)); } }, `${shortDate(item.date)}: ${exerciseNumbers(item)}`))))));
  };
  return row({ lead: picture(info), name: info.name, note: next, onClick: open }, h('strong', {}, `${value(list[0])} ${unit}`), icon('chevron'));
}

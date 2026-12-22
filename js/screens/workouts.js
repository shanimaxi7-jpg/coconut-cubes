import { DAY_LETTERS, DAY_NAMES, addDays, shortDate, today, weekStart, weekday } from '../calc.js';
import { getDay, state, updateDay } from '../data.js';
import { busy, checkbox, field, h, icon, numberInput, openSheet, readNumber, redraw, saveFailed, toast, weekPicker } from '../ui.js';

let selected = null;

export async function renderWorkouts() {
  const now = today();
  const start = weekStart(now);
  if (!selected || selected < start || selected > addDays(start, 6)) selected = now;
  const screen = h('div', { class: 'stack' });

  const draw = async () => {
    const date = selected;
    const day = await getDay(date);
    if (date !== selected) return;
    const change = async (mutate) => {
      try {
        await updateDay(date, mutate);
        return true;
      } catch (error) {
        console.error(error);
        saveFailed();
        return false;
      } finally {
        await draw();
      }
    };
    redraw(screen,
      h('h1', { class: 'center' }, 'אימונים'),
      weekPicker(Array.from({ length: 7 }, (_, index) => addDays(start, index)), date, DAY_LETTERS, DAY_NAMES, (next) => { selected = next; draw(); }),
      h('h2', {}, `יום ${DAY_NAMES[weekday(date)]}, ${shortDate(date)}`),
      h('section', { class: 'card stack' }, workoutBody(day, change, { full: true, locked: date > now })));
  };

  await draw();
  return screen;
}

// Also used in "My day". A future day can be viewed, and is filled in when it arrives.
export function workoutBody(day, change, { full = false, locked = false } = {}) {
  const { workout } = day;
  if (!workout.type || workout.type === 'rest') return [h('h3', {}, 'היום מנוחה')];
  const heading = h('div', { class: 'workout-head' }, icon(workout.type === 'strength' ? 'dumbbell' : 'walk'),
    h('div', {}, h('h3', {}, full ? workout.title : 'האימון של היום'), !full && h('span', {}, [workout.title, workout.extra].filter(Boolean).join(' + '))));
  return [
    heading,
    locked && h('p', { class: 'small' }, 'אפשר לסמן ולרשום כשהיום מגיע.'),
    ...workout.exercises.map((exercise, index) => exerciseRow(exercise, index, change, locked)),
    workout.extra && h('label', { class: 'exercise' },
      h('span', { class: 'meal-name' }, workout.extra),
      h('span', { class: 'check-area' }, checkbox(workout.extra, workout.extra_done, () => change((next) => { next.workout.extra_done = !workout.extra_done; }), { disabled: locked }))),
    workout.walk && walkForm(workout, change, locked),
    workout.yoga && h('label', { class: 'exercise' },
      h('span', { class: 'meal-name' }, 'עשיתי יוגה'),
      h('span', { class: 'check-area' }, checkbox('עשיתי יוגה', workout.yoga.done, () => change((next) => { next.workout.yoga.done = !workout.yoga.done; }), { disabled: locked }))),
  ].filter(Boolean);
}

function exerciseRow(exercise, index, change, locked) {
  const info = state.exercises[exercise.exercise_id];
  const numbers = [`${exercise.sets} סטים × ${exercise.reps} חזרות`, exercise.weight !== null && `${exercise.weight} ק"ג`].filter(Boolean).join(' · ');
  return h('div', { class: 'exercise' },
    h('button', { type: 'button', class: 'meal-name', disabled: locked, 'aria-label': `${info.name}, ${numbers}. עריכה`, onClick: () => openExercise(exercise, index, info, change) },
      h('span', { class: 'strong' }, info.name), h('small', {}, numbers)),
    h('span', { class: 'check-area' }, checkbox(`ביצעתי: ${info.name}`, exercise.done, () => change((next) => { next.workout.exercises[index].done = !exercise.done; }), { disabled: locked })));
}

function openExercise(exercise, index, info, change) {
  const sets = numberInput(exercise.sets, { min: '1', max: '20', step: '1', required: true, inputmode: 'numeric' });
  const reps = numberInput(exercise.reps, { min: '1', max: '200', step: '1', required: true, inputmode: 'numeric' });
  const weight = numberInput(exercise.weight, { max: '500' });
  const button = h('button', { type: 'submit', class: 'btn' }, 'שמירה וסימון וי');
  const save = (event) => {
    event.preventDefault();
    busy(button, async () => {
      const values = { sets: readNumber(sets), reps: readNumber(reps), weight: readNumber(weight), done: true };
      if (await change((next) => { Object.assign(next.workout.exercises[index], values); })) dialog.close();
    });
  };
  const dialog = openSheet(info.name, h('form', { class: 'stack', onSubmit: save },
    h('div', { class: 'three' }, field('סטים', sets), field('חזרות', reps), field('משקל (ק"ג)', weight)),
    info.bodyweight && h('small', {}, 'בתרגיל בלי משקל אפשר להשאיר את המשקל ריק.'),
    button));
}

function walkForm(workout, change, locked) {
  const { walk } = workout;
  const inputs = {
    minutes: numberInput(walk.minutes, { max: '600', disabled: locked }),
    speed: numberInput(walk.speed, { max: '30', disabled: locked }),
    incline: numberInput(walk.incline, { max: '30', disabled: locked }),
    calories: numberInput(walk.calories, { max: '3000', disabled: locked }),
  };
  const button = h('button', { type: 'submit', class: 'btn', disabled: locked }, walk.done ? 'עדכון ההליכה' : 'שמירת ההליכה');
  const save = (event) => {
    event.preventDefault();
    const values = Object.fromEntries(Object.entries(inputs).map(([name, input]) => [name, readNumber(input)]));
    busy(button, async () => {
      if (await change((next) => { next.workout.walk = { ...values, done: true }; })) toast('ההליכה נשמרה ✓');
    });
  };
  return h('form', { class: 'stack', onSubmit: save },
    h('div', { class: 'two' }, field('זמן (דקות)', inputs.minutes), field('מהירות (קמ"ש)', inputs.speed), field('שיפוע', inputs.incline), field('קלוריות', inputs.calories)),
    walk.done && h('p', { class: 'done' }, '✓ ההליכה נרשמה'),
    button,
    walk.done && h('button', { type: 'button', class: 'btn text', onClick: () => change((next) => { next.workout.walk.done = false; }) }, 'ביטול הסימון'));
}

// The physiotherapy exercises: apart from the workouts, on any day, with a weekly count.
// The exercises themselves are personal, so they are kept in the profile and not in this file.
import { lastPhysio, today, weekPhysio, weekStart } from '../calc.js';
import { state } from '../data.js';
import { busy, checkbox, field, h, numberInput, openSheet, readNumber } from '../ui.js';

const numbersText = ({ sets, reps }, perLeg) => [
  sets && (sets === 1 ? 'סט אחד' : `${sets} סטים`),
  reps && `${reps} חזרות${perLeg ? ' לכל רגל' : ''}`,
].filter(Boolean).join(' × ');

export function physioCard(day, change) {
  const { physio } = state.profile.workout_plan;
  if (!physio) return null;
  const locked = day.date > today();
  const count = weekPhysio(state.history, weekStart(day.date), physio);
  return h('section', { class: 'card stack' },
    h('h2', {}, 'פיזיותרפיה'),
    h('p', {}, `השבוע: ${count} מתוך ${physio.per_week}${count >= physio.per_week ? ' ✓' : ''}`),
    h('p', { class: 'small' }, 'אפשר לעשות בכל יום. פעם נספרת כשכל התרגילים של היום מסומנים.'),
    ...physio.exercises.map((exercise) => exerciseRow(day, exercise, change, locked)));
}

function exerciseRow(day, exercise, change, locked) {
  const { id, name, note, per_leg: perLeg } = exercise;
  const current = day.physio[id] ?? { ...(lastPhysio(state.history, id, day.date) ?? exercise), done: false };
  const save = (values) => change((next) => { next.physio[id] = { sets: current.sets, reps: current.reps, done: current.done, ...values }; });
  const numbers = numbersText(current, perLeg);
  return h('div', { class: 'exercise' },
    h('button', { type: 'button', class: 'meal-name', disabled: locked, 'aria-label': `${[name, numbers].filter(Boolean).join(', ')}. עריכה`, onClick: () => openExercise(exercise, current, save) },
      h('span', { class: 'strong' }, name), note && h('small', {}, note), numbers && h('small', {}, numbers)),
    h('span', { class: 'check-area' }, checkbox(`ביצעתי: ${name}`, current.done, () => save({ done: !current.done }), { disabled: locked })));
}

function openExercise({ name, per_leg: perLeg }, current, save) {
  const sets = numberInput(current.sets, { min: '1', max: '20', step: '1', inputmode: 'numeric' });
  const reps = numberInput(current.reps, { min: '1', max: '200', step: '1', inputmode: 'numeric' });
  const button = h('button', { type: 'submit', class: 'btn' }, 'שמירה וסימון וי');
  const submit = (event) => {
    event.preventDefault();
    busy(button, async () => {
      if (await save({ sets: readNumber(sets), reps: readNumber(reps), done: true })) dialog.close();
    });
  };
  const dialog = openSheet(name, h('form', { class: 'stack', onSubmit: submit },
    h('div', { class: 'two' }, field('סטים', sets), field(perLeg ? 'חזרות לכל רגל' : 'חזרות', reps)),
    button));
}

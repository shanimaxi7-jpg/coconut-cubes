// The physiotherapy exercises: apart from the workouts, on fixed days, with a weekly count.
// The exercises themselves are personal, so they are kept in the profile and not in this file.
import { lastPhysio, physioDates, physioDone, today, weekPhysio, weekStart } from '../calc.js';
import { state } from '../data.js';
import { privatePicture } from '../private-picture.js';
import { busy, checkbox, field, h, icon, numberInput, openSheet, readNumber, row } from '../ui.js';

const numbersText = ({ sets, reps }, perLeg) => [
  sets && (sets === 1 ? 'סט אחד' : `${sets} סטים`),
  reps && `${reps} חזרות${perLeg ? ' לכל רגל' : ''}`,
].filter(Boolean).join(' × ');

// One row in the workouts. The exercises open in a panel, with the count of the week.
export function physioRow(day, change, openPanel) {
  const { physio } = state.profile.workout_plan;
  if (!physio) return null;
  const locked = day.date > today();
  const start = weekStart(day.date);
  const count = weekPhysio(state.history, start, physio);
  const dates = physioDates(start, physio, state.profile.start_date);
  const isStarted = Object.values(day.physio).some((exercise) => exercise.done);
  const isPlanned = dates.includes(day.date) || isStarted;
  // On another day it is shown only when one was missed
  if (!isPlanned && (locked || dates.filter((date) => date < day.date).length <= count)) return null;
  const doneToday = physio.exercises.filter(({ id }) => day.physio[id]?.done).length;
  const week = `השבוע ${count} מתוך ${dates.length}${count >= dates.length ? ' ✓' : ''}`;
  const open = () => openPanel('פיזיותרפיה', (now) => [
    h('p', { class: 'small' }, `השבוע ${weekPhysio(state.history, start, physio)} מתוך ${dates.length}. פעם נספרת כשכל התרגילים של היום מסומנים.`),
    h('div', { class: 'stack' }, physio.exercises.map((exercise) => exerciseRow(now, exercise, change, locked))),
  ]);
  return row({ lead: icon('arm'), name: isPlanned ? 'פיזיותרפיה' : 'להשלים פיזיותרפיה', note: `${doneToday} מתוך ${physio.exercises.length} תרגילים · ${week}`, onClick: open },
    physioDone(day, physio) ? h('span', { class: 'flower' }) : icon('chevron'));
}

// The place of the picture is kept, so the text does not move when it arrives
function picture({ picture: file }, className) {
  const { picture_key: key } = state.profile.workout_plan.physio;
  if (!file || !key) return null;
  const image = h('img', { class: className, alt: '', width: 512, height: 512 });
  privatePicture(file, key).then((address) => { if (address) image.src = address; else image.remove(); });
  return image;
}

function exerciseRow(day, exercise, change, locked) {
  const { id, name, note, per_leg: perLeg } = exercise;
  const current = day.physio[id] ?? { ...(lastPhysio(state.history, id, day.date) ?? exercise), done: false };
  const save = (values) => change((next) => { next.physio[id] = { sets: current.sets, reps: current.reps, done: current.done, ...values }; });
  const numbers = numbersText(current, perLeg);
  const image = picture(exercise, 'exercise-image');
  const open = () => (locked ? openSheet(name, picture(exercise, 'exercise-picture')) : openExercise(exercise, current, save));
  return h('div', { class: 'exercise' },
    image,
    h('button', { type: 'button', class: 'meal-name', disabled: locked && !image, 'aria-label': `${[name, numbers].filter(Boolean).join(', ')}. ${locked ? 'תמונה' : 'עריכה'}`, onClick: open },
      h('span', { class: 'strong' }, name), note && h('small', {}, note), numbers && h('small', {}, numbers)),
    h('span', { class: 'check-area' }, checkbox(`ביצעתי: ${name}`, current.done, () => save({ done: !current.done }), { disabled: locked })));
}

function openExercise(exercise, current, save) {
  const { name, per_leg: perLeg } = exercise;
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
    picture(exercise, 'exercise-picture'),
    h('div', { class: 'two' }, field('סטים', sets), field(perLeg ? 'חזרות לכל רגל' : 'חזרות', reps)),
    button));
}

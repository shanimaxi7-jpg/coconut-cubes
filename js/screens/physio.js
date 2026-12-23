// The physiotherapy exercises: apart from the workouts, on fixed days, with a weekly count.
// The exercises themselves are personal, so they are kept in the profile and not in this file.
import { lastPhysio, physioDates, today, weekPhysio, weekStart } from '../calc.js';
import { state } from '../data.js';
import { privatePicture } from '../private-picture.js';
import { busy, checkbox, field, h, numberInput, openSheet, readNumber } from '../ui.js';

const numbersText = ({ sets, reps }, perLeg) => [
  sets && (sets === 1 ? 'סט אחד' : `${sets} סטים`),
  reps && `${reps} חזרות${perLeg ? ' לכל רגל' : ''}`,
].filter(Boolean).join(' × ');

// A day without physiotherapy on which a missed one is made up
let madeUpOn = null;

export function physioCard(day, change, draw) {
  const { physio } = state.profile.workout_plan;
  if (!physio) return null;
  const locked = day.date > today();
  const start = weekStart(day.date);
  const count = weekPhysio(state.history, start, physio);
  const dates = physioDates(start, physio, state.profile.start_date);
  const isStarted = Object.values(day.physio).some((exercise) => exercise.done);
  if (!dates.includes(day.date) && !isStarted && madeUpOn !== day.date) {
    const isMissed = dates.filter((date) => date < day.date).length > count;
    return isMissed && !locked && h('div', {}, h('button', { type: 'button', class: 'btn text', onClick: () => { madeUpOn = day.date; draw(); } }, 'להשלים פיזיותרפיה שלא עשיתי'));
  }
  return h('section', { class: 'card stack' },
    h('h2', {}, 'פיזיותרפיה'),
    h('p', {}, `השבוע: ${count} מתוך ${dates.length}${count >= dates.length ? ' ✓' : ''}`),
    h('p', { class: 'small' }, 'פעם נספרת כשכל התרגילים של היום מסומנים.'),
    ...physio.exercises.map((exercise) => exerciseRow(day, exercise, change, locked)));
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

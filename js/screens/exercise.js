// One exercise of the strength workout: its picture, the weight, and what the coach suggests
import { DAY_NAMES, shortDate, weekday } from '../calc.js';
import { FEELINGS, performances, plannedTarget, stepOf, suggest } from '../coach.js';
import { saveProfile, state } from '../data.js';
import { busy, checkbox, field, h, icon, numberInput, openSheet, readNumber, saveFailed, toast } from '../ui.js';

// An exercise that was added in the chat is not in the file, so it carries its own name
export const exerciseInfo = (exercise) => state.exercises[exercise.exercise_id] ?? { name: exercise.name };
export const exerciseNumbers = ({ sets, reps, weight }) => [`${sets} סטים × ${reps} חזרות`, weight !== null && `${weight} ק"ג`].filter(Boolean).join(' · ');

const ARROWS = { up: ' ↑', down: ' ↓', stay: '', first: '' };
const weightText = (weight, info) => `${weight} ק"ג${info.per_hand ? ' לכל יד' : ''}`;
const feelingName = (id) => FEELINGS.find((feeling) => feeling.id === id)?.name;

// beforeDate: null looks at everything that was done, for the next time
export function adviceFor(exercise, beforeDate) {
  const { workout_plan: plan } = state.profile;
  const id = exercise.exercise_id;
  const info = exerciseInfo(exercise);
  const target = beforeDate === null ? plannedTarget(plan, exercise) : exercise.target ?? plannedTarget(plan, exercise);
  const done = performances(state.history, id, beforeDate);
  return { info, target, last: done[0] ?? null, advice: suggest(done, target, { step: stepOf(plan, info, id), bodyweight: info.bodyweight }) };
}

// What to do now. A weight that was already chosen for this day, for example in the chat, comes first.
const valuesFor = (exercise, advice, byReps) => ({
  sets: exercise.sets, reps: byReps && !exercise.done ? advice.reps : exercise.reps,
  weight: exercise.done ? exercise.weight : exercise.weight ?? advice.weight,
});

const sameExercise = (id) => (item) => item.exercise_id === id && !item.moved_to;

export function exerciseRow(day, exercise, change, locked) {
  const { info, target, last, advice } = adviceFor(exercise, day.date);
  if (exercise.moved_to) {
    return h('div', { class: 'exercise' }, h('p', { class: 'meal-name' }, h('span', { class: 'strong' }, info.name), h('small', {}, `הועבר ל${dayName(exercise.moved_to)}`)));
  }
  const id = exercise.exercise_id;
  const byReps = info.bodyweight && advice.weight === null;
  const values = valuesFor(exercise, advice, byReps);
  const set = (fields) => change((next) => { Object.assign(next.workout.exercises.find(sameExercise(id)), fields); });
  const toggle = () => set(exercise.done ? { done: false } : { ...values, target: { sets: target.sets, reps: byReps ? values.reps : target.reps }, done: true });
  const isSuggested = !exercise.done && exercise.weight === null;
  const arrow = isSuggested ? ARROWS[advice.move] : '';
  const action = locked ? 'תמונה' : 'תמונה ורישום';
  const open = () => (locked
    ? openSheet(info.name, h('div', { class: 'stack' }, exercisePicture(info), coachLine(advice, info, byReps)))
    : openExercise(exercise, day.date, change));

  return h('div', { class: 'exercise with-more' },
    info.image && h('img', { class: 'exercise-image', src: info.image, alt: '', loading: 'lazy' }),
    h('button', { type: 'button', class: 'meal-name', 'aria-label': `${info.name}, ${exerciseNumbers(values)}. ${action}`, onClick: open },
      h('span', { class: 'strong' }, info.name), h('small', {}, `${values.sets} סטים × ${values.reps} חזרות${byReps ? arrow : ''}`),
      values.weight !== null ? h('span', { class: 'tag weight-tag' }, weightText(values.weight, info) + arrow)
        : !locked && !byReps && h('span', { class: 'tag weight-tag' }, '+ משקל'),
      exercise.note && h('small', {}, exercise.note),
      exercise.moved_from && h('small', {}, `הועבר מ${dayName(exercise.moved_from)}`)),
    h('span', { class: 'check-area' }, checkbox(`ביצעתי: ${info.name}`, exercise.done, toggle, { disabled: locked })),
    !exercise.done && last && advice.move !== 'first' && h('p', { class: 'more small' }, advice.reason),
    exercise.done && !locked && (exercise.feel
      ? h('p', { class: 'more small' }, `הרגיש: ${feelingName(exercise.feel)}`, exercise.feel === 'pain' && '. אם זה עדיין כואב, לעצור כאן ולשאול בפיזיותרפיה.')
      : h('div', { class: 'more feelings' }, h('span', { class: 'small' }, 'איך זה הרגיש?'),
        feelingPills(info.name, null, (feel) => set({ feel })))));
}

const feelingPills = (name, chosen, onPick) => h('div', { class: 'four', role: 'group', 'aria-label': `איך הרגיש: ${name}` }, FEELINGS.map((feeling) =>
  h('button', { type: 'button', class: 'pill', 'aria-pressed': String(feeling.id === chosen), onClick: () => onPick(feeling.id) }, feeling.name)));

const dayName = (date) => `יום ${DAY_NAMES[weekday(date)]}, ${shortDate(date)}`;

const exercisePicture = ({ image, alt }) => image && h('div', { class: 'stack small-gap' },
  h('img', { class: 'exercise-picture', src: image, alt: '', width: 512, height: 512 }), h('p', { class: 'small center' }, `${alt}.`));

const TITLES = { up: 'אפשר לעלות', stay: 'נשארים', down: 'יורדים קצת', first: 'פעם ראשונה' };
const coachLine = (advice, info, byReps) => h('div', { class: 'coach' },
  h('strong', {}, icon('dumbbell'), [TITLES[advice.move], byReps ? `${advice.reps} חזרות` : advice.weight !== null && weightText(advice.weight, info)].filter(Boolean).join(': ')),
  h('p', {}, advice.reason));

// A number with minus and plus
function stepper(label, input, step) {
  const move = (direction) => {
    const next = Math.max(Number(input.min) || 0, Math.round(((readNumber(input) || 0) + direction * step) * 100) / 100);
    input.value = String(next);
  };
  return field(label, h('div', { class: 'stepper' },
    h('button', { type: 'button', class: 'cup-btn', 'aria-label': `פחות, ${label}`, onClick: () => move(-1) }, '−'),
    input,
    h('button', { type: 'button', class: 'cup-btn', 'aria-label': `יותר, ${label}`, onClick: () => move(1) }, '+')), null, input);
}

export function openExercise(exercise, date, change) {
  const { info, target, last, advice } = adviceFor(exercise, date);
  const { workout_plan: plan } = state.profile;
  const id = exercise.exercise_id;
  const byReps = info.bodyweight && advice.weight === null;
  const values = valuesFor(exercise, advice, byReps);
  const step = stepOf(plan, info, id);
  const weight = numberInput(values.weight, { max: '500' });
  const sets = numberInput(values.sets, { min: '1', max: '20', step: '1', required: true, inputmode: 'numeric' });
  const reps = numberInput(values.reps, { min: '1', max: '200', step: '1', required: true, inputmode: 'numeric' });
  let feel = exercise.done ? exercise.feel ?? null : null;
  const feelings = h('div', {});
  const drawFeelings = () => feelings.replaceChildren(feelingPills(info.name, feel, (next) => { feel = next === feel ? null : next; drawFeelings(); }));
  drawFeelings();

  const button = h('button', { type: 'submit', class: 'btn' }, exercise.done ? 'שמירה' : 'שמירה וסימון וי');
  const save = (event) => {
    event.preventDefault();
    busy(button, async () => {
      const fields = {
        sets: readNumber(sets), reps: readNumber(reps), weight: readNumber(weight), feel, done: true,
        target: exercise.done && exercise.target ? exercise.target : { sets: target.sets, reps: byReps && !exercise.done ? advice.reps : target.reps },
      };
      if (await change((next) => { Object.assign(next.workout.exercises.find(sameExercise(id)), fields); })) dialog.close();
    });
  };
  const dialog = openSheet(info.name, h('form', { class: 'stack', onSubmit: save },
    exercisePicture(info),
    !exercise.done && coachLine(advice, info, byReps),
    last && h('p', { class: 'small' }, `פעם קודמת, ${shortDate(last.date)}: ${exerciseNumbers(last)}${last.feel ? ` · ${feelingName(last.feel)}` : ''}`),
    stepper(`משקל (ק"ג${info.per_hand ? ' לכל יד' : ''})`, weight, step),
    info.bodyweight && h('small', {}, 'בתרגיל בלי משקל אפשר להשאיר את המשקל ריק.'),
    h('div', { class: 'two' }, stepper('סטים', sets, 1), stepper('חזרות בכל סט', reps, 1)),
    h('div', { class: 'stack small-gap' }, h('span', { class: 'small' }, 'איך זה הרגיש? (רשות)'), feelings),
    button,
    settings(id, { step, ...plannedTarget(plan, exercise) }, () => { dialog.close(); change(() => {}); })));
}

// Machines differ, so the step and the target can be changed for each exercise
function settings(id, { step, sets, reps }, onSaved) {
  const inputs = {
    step: numberInput(step, { min: '0.25', max: '50' }), sets: numberInput(sets, { min: '1', max: '20', step: '1' }), reps: numberInput(reps, { min: '1', max: '200', step: '1' }),
  };
  const button = h('button', { type: 'button', class: 'btn second' }, 'שמירת ההגדרות');
  button.addEventListener('click', () => busy(button, async () => {
    if (!Object.values(inputs).every((input) => input.value && input.reportValidity())) return;
    const { workout_plan: plan } = state.profile;
    const values = Object.fromEntries(Object.entries(inputs).map(([name, input]) => [name, readNumber(input)]));
    try {
      await saveProfile({ workout_plan: { ...plan, coach: { ...plan.coach, [id]: values } } });
      onSaved();
      toast('ההגדרות נשמרו ✓');
    } catch (error) {
      console.error(error);
      saveFailed();
    }
  }));
  return h('details', {}, h('summary', { class: 'small' }, 'הגדרות התרגיל'), h('div', { class: 'stack small-gap' },
    h('div', { class: 'three' }, field('קפיצה (ק"ג)', inputs.step), field('יעד סטים', inputs.sets), field('יעד חזרות', inputs.reps)),
    h('small', {}, 'הקפיצה היא כמה מוסיפים כשעולים במשקל. היעד חל מהאימון הבא.'), button));
}

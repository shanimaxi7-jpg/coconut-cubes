// The panels behind "change" in the workouts: something else, a day without a workout, and the list of exercises
import { DAY_NAMES, addDays, didSomething, shortDate, today, weekday } from '../calc.js';
import { changePlannedExercises, getDay, state, updateDay } from '../data.js';
import { busy, field, h, icon, iconButton, numberInput, openLive, openSheet, readNumber, saveFailed, toast } from '../ui.js';
import { OTHER_NAMES, addExercise, addOther, chooseWorkout, removeExercise, removeOther, takeWorkout } from '../workout-edit.js';
import { exerciseInfo } from './exercise.js';

const dayName = (date) => `יום ${DAY_NAMES[weekday(date)]}, ${shortDate(date)}`;
const isRest = ({ type }) => !type || type === 'rest';

// Pills where one is chosen. onPick gets its id.
export function choice(label, options, onPick, chosen = null) {
  const view = h('div', { class: 'pills', role: 'group', 'aria-label': label });
  const draw = () => view.replaceChildren(...options.map(({ id, name }) =>
    h('button', { type: 'button', class: 'pill', 'aria-pressed': String(id === chosen), onClick: () => { chosen = id; draw(); onPick(id); } }, name)));
  draw();
  return view;
}

// ---- Something else, or something more ----

// isMore: from the button that adds, so nothing that was planned is replaced unless it is chosen
export function openOther(day, change, { isMore = false } = {}) {
  const { workout, date } = day;
  const { rotation } = state.profile.workout_plan;
  const isAhead = date > today();
  const name = h('input', { type: 'text', maxlength: '60', required: true, placeholder: 'למשל: שיעור ריקוד' });
  const minutes = numberInput(null, { min: '1', max: '600', step: '1', inputmode: 'numeric' });
  const places = [
    { id: 'all', name: 'במקום האימון' },
    workout.extra && { id: 'extra', name: `במקום ${workout.extra}` },
    { id: null, name: 'בנוסף לאימון' },
  ].filter(Boolean);
  let instead = isMore ? null : 'all';
  const button = h('button', { type: 'submit', class: 'btn' }, isAhead ? 'שמירה' : 'שמירה וסימון וי');
  const save = (event) => {
    event.preventDefault();
    if (!name.value.trim()) return;
    busy(button, async () => {
      const other = { id: crypto.randomUUID(), name: name.value.trim(), minutes: readNumber(minutes), done: !isAhead };
      if (await change((next) => addOther(next, other, instead))) dialog.close();
    });
  };
  // A day has one strength workout, so adding one is only for a day of rest
  const strength = isMore && !isRest(workout) ? [] : (rotation?.workouts ?? []).filter(({ title }) => title !== workout.title);
  const dialog = openSheet(isMore ? 'מה להוסיף?' : isAhead ? 'מה עושים ביום הזה?' : 'מה עשית?', h('div', { class: 'stack' },
    h('form', { class: 'stack', onSubmit: save },
      choice('סוג הפעילות', OTHER_NAMES.map((id) => ({ id, name: id })), (id) => { name.value = id; }),
      h('div', { class: 'two' }, field('שם', name), field('כמה דקות? (לא חובה)', minutes)),
      !isRest(workout) && choice('במקום מה', places, (id) => { instead = id; }, instead),
      button),
    strength.length > 0 && h('div', { class: 'stack small-gap' }, h('span', { class: 'small' }, 'או אימון כוח מהתוכנית:'),
      strength.map((plan) => {
        const pick = h('button', { type: 'button', class: 'btn second', onClick: () => busy(pick, async () => {
          if (await change((next) => chooseWorkout(next, state.profile.workout_plan, plan))) dialog.close();
        }) }, plan.title);
        return pick;
      })),
    h('p', { class: 'small' }, 'השינוי הוא רק ליום הזה, ואפשר לחזור לתוכנית.')));
}

export const deleteOther = (change, id) => change((next) => removeOther(next, id));

// ---- A day that was missed ----

export async function openLater(day, draw) {
  const dates = Array.from({ length: 6 }, (_, index) => addDays(today(), index + (day.date === today() ? 1 : 0)));
  let days;
  try {
    days = (await Promise.all(dates.map((date) => getDay(date)))).filter(({ workout }) => !didSomething(workout) && !workout.skipped);
  } catch (error) {
    console.error(error);
    toast('לא הצלחתי לטעון את הימים. בדקי את החיבור לאינטרנט ונסי שוב.', true);
    return;
  }
  const take = async (other) => {
    try {
      await updateDay(other.date, (next) => takeWorkout(next, day.workout));
      dialog.close();
      toast(`האימון נקבע ל${dayName(other.date)} ✓`);
    } catch (error) {
      console.error(error);
      saveFailed();
    }
    await draw();
  };
  const dialog = openSheet('באיזה יום לעשות אותו?', h('div', { class: 'stack' },
    h('p', { class: 'small' }, `${day.workout.title} יבוא במקום מה שמתוכנן באותו יום.`),
    h('ul', { class: 'rows' }, days.map((other) => {
      const button = h('button', { type: 'button', class: 'meal-name', onClick: () => busy(button, () => take(other)) },
        h('span', { class: 'strong' }, dayName(other.date)), h('small', {}, isRest(other.workout) ? 'מנוחה' : other.workout.title));
      return h('li', {}, button);
    }))));
}

// ---- Adding and deleting exercises ----

// Asks whether it is for this workout or for good, when the workout is one of the plan
function askScope(title, note, day, onChoose) {
  const isPlanned = state.profile.workout_plan.rotation?.workouts.some((plan) => plan.title === day.workout.title);
  const option = (text, always) => {
    const button = h('button', { type: 'button', class: always ? 'btn second' : 'btn', onClick: () => busy(button, async () => { if (await onChoose(always)) dialog.close(); }) }, text);
    return button;
  };
  const dialog = openSheet(title, h('div', { class: 'stack' }, note && h('p', { class: 'small' }, note),
    option('רק באימון הזה', false), isPlanned && option(`תמיד, בכל "${day.workout.title}"`, true)));
}

// The day of the screen and the plan. A done exercise stays in its day, with its weight.
async function changeExercises(day, change, always, onDay, onPlan) {
  if (always) {
    try {
      await changePlannedExercises(day.workout.title, day.date, onPlan);
    } catch (error) {
      console.error(error);
      saveFailed();
      return false;
    }
  }
  return change(({ workout }) => onDay(workout.exercises));
}

export function openExerciseList(getShown, change) {
  const remove = (exercise) => {
    const id = exercise.exercise_id;
    const { name } = exerciseInfo(exercise);
    askScope(`למחוק את ${name}?`, exercise.done ? 'סימנת שעשית אותו. מחיקה רק מהאימון הזה מוחקת גם את מה שרשמת בו. מחיקה לתמיד משאירה אותו ביום הזה.' : 'המשקלים מאימונים קודמים נשמרים.', getShown(), async (always) => {
      const isKept = always && exercise.done;
      const done = await changeExercises(getShown(), change, always, (list) => { if (!isKept) removeExercise(list, id); }, (list) => removeExercise(list, id));
      if (done) { toast(`${name} נמחק ✓`); refresh(); }
      return done;
    });
  };
  const add = () => openAdd(getShown(), change, () => refresh());
  const refresh = openLive('התרגילים באימון', () => {
    const list = getShown().workout.exercises.filter((exercise) => !exercise.moved_to);
    return [
      h('ul', { class: 'rows' }, list.map((exercise) => h('li', {}, h('span', { class: 'grow' }, exerciseInfo(exercise).name),
        iconButton('trash', `מחיקה: ${exerciseInfo(exercise).name}`, () => remove(exercise))))),
      h('button', { type: 'button', class: 'btn second', onClick: add }, icon('plus'), 'הוספת תרגיל'),
    ];
  });
}

function openAdd(day, change, onAdded) {
  const taken = new Set(day.workout.exercises.filter((exercise) => !exercise.moved_to).map((exercise) => exercise.exercise_id));
  const known = Object.entries(state.exercises).filter(([id]) => !taken.has(id)).sort(([, a], [, b]) => a.name.localeCompare(b.name, 'he'));
  const search = h('input', { type: 'text', maxlength: '60', placeholder: 'חיפוש, או שם של תרגיל חדש' });
  const sets = numberInput(3, { min: '1', max: '20', step: '1', inputmode: 'numeric' });
  const reps = numberInput(12, { min: '1', max: '200', step: '1', inputmode: 'numeric' });
  const list = h('ul', { class: 'rows' });
  const pick = (id, name) => {
    const target = { sets: readNumber(sets) || 3, reps: readNumber(reps) || 12 };
    // One that is not in the file carries its own name
    const planned = { exercise_id: id, ...target, ...(!state.exercises[id] && { name }) };
    askScope(`להוסיף ${name}?`, `${target.sets} סטים של ${target.reps}.`, day, async (always) => {
      const isLater = always && day.date < today();
      const done = await changeExercises(day, change, always,
        // For good, from a workout that is over: it begins with the next one
        (exercises) => { if (!isLater) addExercise(exercises, { ...planned, target, weight: null, done: false, moved_from: null }); }, (exercises) => addExercise(exercises, planned));
      if (done) { dialog.close(); toast(`${name} נוסף${isLater ? ' מהאימון הבא' : ''} ✓`); onAdded(); }
      return done;
    });
  };
  const draw = () => {
    const text = search.value.trim();
    const found = known.filter(([, { name }]) => name.includes(text));
    const line = (id, name, label = name) => h('li', {}, h('button', { type: 'button', class: 'meal-name', onClick: () => pick(id, name) }, h('span', { class: 'strong' }, label)));
    list.replaceChildren(...found.map(([id, { name }]) => line(id, name)),
      ...(text && !Object.values(state.exercises).some(({ name }) => name === text) && !taken.has(`custom:${text}`) ? [line(`custom:${text}`, text, `תרגיל חדש: ${text}`)] : []));
  };
  search.addEventListener('input', draw);
  draw();
  const dialog = openSheet('איזה תרגיל להוסיף?', h('div', { class: 'stack' }, field('תרגיל', search), h('div', { class: 'two' }, field('סטים', sets), field('חזרות', reps)), list));
}

import { DAY_LETTERS, DAY_NAMES, activitiesOn, addDays, didSomething, planDays, plannedMinutes, shortDate, today, weekStart, weekday, walkMinutesLeft } from '../calc.js';
import { getDay, moveExercises, state, swapWorkouts, updateDay } from '../data.js';
import { busy, checkbox, field, h, icon, numberInput, openSheet, readNumber, redraw, saveFailed, screenHead, sectionTitle, toast } from '../ui.js';
import { exerciseInfo, exerciseRow } from './exercise.js';
import { physioCard } from './physio.js';

let selected = null;

export async function renderWorkouts() {
  const now = today();
  const start = weekStart(now);
  if (!selected || selected < start || selected > addDays(start, 6)) selected = now;
  const screen = h('div', { class: 'screen' });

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
    const buttons = [date <= now && moveButton(day, draw), date >= now && !didSomething(day.workout) && swapButton(day, draw)].filter(Boolean);
    redraw(screen,
      screenHead('אימונים'),
      dayTiles(await Promise.all(planDays(start, state.profile.start_date).map((other) => getDay(other))), date, (next) => { selected = next; draw(); }),
      sectionTitle('calendar', `יום ${DAY_NAMES[weekday(date)]}, ${shortDate(date)}`),
      h('section', { class: 'card workout-card' }, workoutHead(day), h('div', { class: 'stack' }, workoutBody(day, change, date > now))),
      activitiesCard(day, change, date > now),
      date <= now && makeupCard(day, change),
      buttons.length > 0 && h('div', { class: 'stack' }, buttons),
      physioCard(day, change, draw));
  };

  await draw();
  return screen;
}

const isRest = ({ type }) => !type || type === 'rest';
const workoutIcon = (workout) => (isRest(workout) ? 'rest' : workout.type === 'strength' ? 'dumbbell' : 'walk');

// The week, with what each day has
const dayTiles = (days, date, onPick) => h('div', { class: 'day-tiles', role: 'group', 'aria-label': 'בחירת יום' }, days.map((day) =>
  h('button', { type: 'button', 'aria-pressed': String(day.date === date), 'aria-label': `יום ${DAY_NAMES[weekday(day.date)]}`, onClick: () => onPick(day.date) },
    icon(workoutIcon(day.workout)), h('span', {}, DAY_LETTERS[weekday(day.date)]))));

const minutesOf = ({ walk, yoga }) => walk?.minutes ?? yoga?.minutes;
const exercisesDone = ({ exercises = [] }) => {
  const list = exercises.filter((exercise) => !exercise.moved_to);
  return list.length ? `${list.filter((exercise) => exercise.done).length} מתוך ${list.length} תרגילים` : null;
};

// What the workout is, on the picture. more: a button under it.
export function workoutHead({ workout }, heading = null, more = null) {
  const amount = exercisesDone(workout) ?? (minutesOf(workout) && `${minutesOf(workout)} דקות`);
  return h('div', { class: 'workout-view' },
    heading && h('p', { class: 'strong' }, icon(workoutIcon(workout)), heading),
    h('h2', {}, isRest(workout) ? 'היום מנוחה' : [workout.title, workout.extra].filter(Boolean).join(' + ')),
    !isRest(workout) && amount && h('p', {}, icon('clock'), amount),
    more);
}

// Also used in "My day". A future day can be viewed, and is filled in when it arrives.
export function workoutBody(day, change, locked = false) {
  const { workout } = day;
  if (isRest(workout)) return [];
  return [
    locked && h('p', { class: 'small' }, 'זו התוכנית. מה שעשית בפועל, גם יותר או פחות, רושמים כשהיום מגיע.'),
    ...workout.exercises.map((exercise) => exerciseRow(day, exercise, change, locked)),
    workout.extra && timedRow({
      name: workout.extra, minutes: Number.parseInt(workout.extra, 10) || null, done: workout.extra_done, locked,
      save: (minutes, done) => change(({ workout: next }) => {
        next.extra_done = done;
        if (minutes) next.extra = next.extra.replace(/^\d+/, String(minutes));
      }),
    }),
    workout.walk && (locked ? plannedWalk(workout.walk) : walkForm(workout, change)),
    workout.yoga && timedRow({
      name: 'יוגה', note: workout.yoga.minutes ? `${workout.yoga.minutes} דקות` : null, minutes: workout.yoga.minutes ?? null, done: workout.yoga.done, locked,
      save: (minutes, done) => change(({ workout: next }) => { next.yoga = { done, minutes }; }),
    }),
  ].filter(Boolean);
}

// Yoga, surfing and the like, next to the workout of the day. Also used in "My day".
export function activitiesCard(day, change, locked = false) {
  const list = activitiesOn(state.profile.workout_plan, day.date);
  if (!list.length) return null;
  return h('section', { class: 'card stack' }, h('h2', {}, 'בנוסף לאימון'), list.map(({ id, name, optional }) => {
    const { minutes = null, done = false } = day.activities[id] ?? {};
    return timedRow({
      name, note: [optional && 'רשות', minutes && `${minutes} דקות`].filter(Boolean).join(' · '), minutes, done, locked,
      save: (newMinutes, isDone) => change((next) => { next.activities[id] = { minutes: newMinutes, done: isDone }; }),
    });
  }));
}

// Something that is measured in minutes: a tap on the name changes how long it really took
function timedRow({ name, note, minutes, done, locked, save }) {
  const open = () => {
    const input = numberInput(minutes, { min: '1', max: '600', step: '1', required: true, inputmode: 'numeric' });
    const button = h('button', { type: 'submit', class: 'btn' }, 'שמירה וסימון וי');
    const submit = (event) => {
      event.preventDefault();
      busy(button, async () => { if (await save(readNumber(input), true)) dialog.close(); });
    };
    const dialog = openSheet(name, h('form', { class: 'stack', onSubmit: submit }, field('כמה דקות עשית', input), button));
  };
  return h('div', { class: 'exercise' },
    h('button', { type: 'button', class: 'meal-name', disabled: locked, 'aria-label': `${[name, note].filter(Boolean).join(', ')}. שינוי הדקות`, onClick: open },
      h('span', { class: 'strong' }, name), note && h('small', {}, note), !locked && h('small', {}, 'לחיצה כאן לשינוי הדקות')),
    h('span', { class: 'check-area' }, checkbox(`ביצעתי: ${name}`, done, () => save(minutes, !done), { disabled: locked })));
}

// A coming day shows the plan as text, because fields that cannot be changed look broken
const plannedWalk = ({ minutes, incline }) =>
  h('p', {}, ['מתוכנן', minutes && `${minutes} דקות`, incline && `שיפוע ${incline}`].filter(Boolean).join(' · '));

const dayName = (date) => `יום ${DAY_NAMES[weekday(date)]}, ${shortDate(date)}`;

function walkForm(workout, change) {
  const { walk } = workout;
  const inputs = {
    minutes: numberInput(walk.minutes, { max: '600' }),
    speed: numberInput(walk.speed, { max: '30' }),
    incline: numberInput(walk.incline, { max: '30' }),
    calories: numberInput(walk.calories, { max: '3000' }),
  };
  const button = h('button', { type: 'submit', class: 'btn' }, walk.done ? 'עדכון ההליכה' : 'שמירת ההליכה');
  const save = (event) => {
    event.preventDefault();
    const values = Object.fromEntries(Object.entries(inputs).map(([name, input]) => [name, readNumber(input)]));
    busy(button, async () => {
      if (await change((next) => { next.workout.walk = { ...values, planned: plannedMinutes(next.workout, state.profile.workout_plan) || null, done: true }; })) toast('ההליכה נשמרה ✓');
    });
  };
  return h('form', { class: 'stack', onSubmit: save },
    h('p', { class: 'small' }, 'כתבי מה עשית בפועל. אפשר לשנות גם אחרי השמירה.'),
    h('div', { class: 'two' }, field('זמן (דקות)', inputs.minutes), field('מהירות (קמ"ש)', inputs.speed), field('שיפוע', inputs.incline), field('קלוריות', inputs.calories)),
    walk.done && h('p', { class: 'done' }, '✓ ההליכה נרשמה'),
    button,
    walk.done && h('button', { type: 'button', class: 'btn text', onClick: () => change((next) => { next.workout.walk.done = false; }) }, 'ביטול הסימון'));
}

// ---- Walking minutes to make up ----

const minutesText = (count) => (count === 1 ? 'דקה אחת' : `${count} דקות`);

// Also used in "My day". Minutes can be made up on any day, also on a day without a walk.
export function makeupCard(day, change) {
  const left = walkMinutesLeft(state.history, state.profile.workout_plan, today(), state.profile.start_date);
  const made = day.workout.makeup_minutes ?? null;
  if (!left && !made) return null;
  const input = numberInput(made, { min: '0', max: '600', step: '1', inputmode: 'numeric', required: !made });
  const button = h('button', { type: 'submit', class: 'btn' }, made ? 'עדכון' : 'רישום');
  const save = (event) => {
    event.preventDefault();
    busy(button, async () => {
      const minutes = readNumber(input);
      if (await change((next) => { next.workout.makeup_minutes = minutes || null; })) toast('הדקות נשמרו ✓');
    });
  };
  return h('section', { class: 'card stack small-gap' },
    h('h2', {}, 'השלמת הליכה'),
    h('p', {}, left ? `נשארו ${minutesText(left)} להשלים השבוע.` : 'הכול הושלם השבוע ✓'),
    h('form', { class: 'add-line', onSubmit: save }, field('השלמתי, מעבר להליכה של היום (דקות)', input), button),
    left > 0 && h('small', {}, 'אפשר גם להאריך הליכה אחרת. ביום ראשון מתחילים מחדש.'));
}

// ---- Moving what is left to the next workout day ----

const MAX_MOVED = 3;

function moveButton(day, draw) {
  const left = (day.workout.exercises ?? []).filter((exercise) => !exercise.done && !exercise.moved_to && !exercise.optional);
  if (!left.length) return null;
  const move = async (ids) => {
    try {
      const target = await moveExercises(day.date, ids);
      toast(`הועבר ל${dayName(target)} ✓`);
      return true;
    } catch (error) {
      console.error(error);
      saveFailed('ההעברה');
      return false;
    } finally {
      await draw();
    }
  };
  const button = h('button', { type: 'button', class: 'btn second', onClick: () => {
    if (left.length > MAX_MOVED) chooseExercises(left, move);
    else busy(button, () => move(left.map((exercise) => exercise.exercise_id)));
  } }, 'להעביר למחר');
  return h('div', { class: 'stack small-gap' }, button, h('small', { class: 'center' }, 'מה שלא סומן עובר ליום האימון הבא.'));
}

function chooseExercises(left, move) {
  const chosen = new Set();
  const button = h('button', { type: 'button', class: 'btn', disabled: true, onClick: () => busy(button, async () => {
    if (await move([...chosen])) dialog.close();
  }) }, 'להעביר את מה שסימנתי');
  const boxes = left.map((exercise) => {
    const { name } = exerciseInfo(exercise);
    const box = checkbox(name, false, () => {
      if (box.checked) chosen.add(exercise.exercise_id);
      else chosen.delete(exercise.exercise_id);
      button.disabled = chosen.size === 0;
      for (const other of boxes) other.disabled = chosen.size >= MAX_MOVED && !other.checked;
    });
    return box;
  });
  const dialog = openSheet('מה הכי חשוב להשלים?', h('div', { class: 'stack' },
    h('p', {}, `נשארו ${left.length} תרגילים. כדי שהאימון הבא לא יהיה עמוס, אפשר להעביר עד ${MAX_MOVED}.`),
    h('ul', { class: 'rows' }, boxes.map((box) => h('li', {}, h('label', { class: 'shop' }, box, h('span', {}, box.getAttribute('aria-label')))))),
    button));
}

// ---- Swapping two days of the same week ----

const workoutName = ({ title, type }) => (!type || type === 'rest' ? 'מנוחה' : title);

function swapButton(day, draw) {
  const button = h('button', { type: 'button', class: 'btn second', onClick: () => busy(button, async () => {
    try {
      const dates = planDays(weekStart(day.date), state.profile.start_date).filter((date) => date >= today() && date !== day.date);
      const days = (await Promise.all(dates.map((date) => getDay(date)))).filter((other) => !didSomething(other.workout));
      chooseDay(day, days, draw);
    } catch (error) {
      console.error(error);
      toast('לא הצלחתי לטעון את הימים. בדקי את החיבור לאינטרנט ונסי שוב.', true);
    }
  }) }, 'להחליף עם יום אחר');
  return button;
}

function chooseDay(day, days, draw) {
  const swap = async (other) => {
    try {
      await swapWorkouts(day.date, other.date);
      dialog.close();
      toast(`הוחלף עם ${dayName(other.date)} ✓`);
    } catch (error) {
      console.error(error);
      saveFailed('ההחלפה');
    }
    await draw();
  };
  const dialog = openSheet('עם איזה יום להחליף?', h('div', { class: 'stack' },
    h('p', {}, `ב${dayName(day.date)} מתוכנן: ${workoutName(day.workout)}. ההחלפה היא רק לשבוע הזה.`),
    days.length
      ? h('ul', { class: 'rows' }, days.map((other) => {
        const button = h('button', { type: 'button', class: 'meal-name', onClick: () => busy(button, () => swap(other)) },
          h('span', { class: 'strong' }, dayName(other.date)), h('small', {}, workoutName(other.workout)));
        return h('li', {}, button, icon('swap'));
      }))
      : h('p', {}, 'לא נשאר השבוע יום אחר שאפשר להחליף איתו.')));
}

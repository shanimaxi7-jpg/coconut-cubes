import { DAY_LETTERS, DAY_NAMES, activitiesOn, addDays, didSomething, physioDates, physioDone, planDays, plannedMinutes, shortDate, today, weekStart, weekday, walkMinutesLeft, workoutDone } from '../calc.js';
import { getDay, moveExercises, state, swapWorkouts, updateDay } from '../data.js';
import { busy, checkbox, field, h, icon, numberInput, openChoices, openLive, openSheet, readNumber, redraw, row, saveFailed, screenHead, toast } from '../ui.js';
import { exerciseInfo, exerciseRow } from './exercise.js';
import { physioRow } from './physio.js';
import { openPlan } from './plan.js';
import { choice, deleteOther, openExerciseList, openLater, openOther } from './edit-workout.js';
import { addOther, backToPlan, isWalking, walkText } from '../workout-edit.js';

let selected = null;

export async function renderWorkouts() {
  const now = today();
  const start = weekStart(now);
  if (!selected || selected < start || selected > addDays(start, 6)) selected = now;
  const screen = h('div', { class: 'screen compact' });
  // Draws an open panel again, when there is one
  let refresh = () => {};
  let shown = null;
  const open = (title, view) => { refresh = openLive(title, () => view(shown)); };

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
    const locked = date > now;
    const { workout } = day;
    const option = (text, onClick) => h('button', { type: 'button', class: 'btn second', onClick }, text);
    const buttons = workout.skipped ? [] : [
      !isRest(workout) && option(locked ? 'לעשות משהו אחר' : 'עשיתי משהו אחר', () => openOther(day, change)),
      workout.type === 'strength' && option('להוסיף או למחוק תרגיל', () => openExerciseList(() => shown, change)),
      !isRest(workout) && !locked && option('לא הרגשתי טוב, לא התאמנתי', () => change((next) => { next.workout.skipped = 'sick'; })),
      date <= now && moveButton(day, draw),
      date >= now && !didSomething(workout) && swapButton(day, draw),
      workout.replaced && option('לחזור לתוכנית', () => change(backToPlan)),
    ].filter(Boolean);
    const more = [
      ...activityRows(day, change, locked),
      physioRow(day, change, open),
      !locked && makeupRow(day, change),
    ].filter(Boolean);
    redraw(screen,
      screenHead('אימונים'),
      dayTiles(await Promise.all(planDays(start, state.profile.start_date).map((other) => getDay(other))), date, (next) => { selected = next; draw(); }),
      h('div', { class: 'title-line' },
        h('div', { class: 'grow' }, h('h2', {}, workoutName(day.workout)),
          h('small', {}, [dayName(date), !workout.skipped && exercisesDone(workout)?.replace(' תרגילים', ''), locked && 'התוכנית'].filter(Boolean).join(' · '))),
        !workout.skipped && h('button', { type: 'button', class: 'action', 'aria-label': 'להוסיף פעילות', onClick: () => openOther(day, change, { isMore: true }) }, icon('plus'), 'להוסיף'),
        buttons.length > 0 && h('button', { type: 'button', class: 'action', onClick: () => openChoices('שינוי באימון', h('div', { class: 'stack' }, buttons)) }, 'שינוי')),
      workout.skipped ? skippedCard(day, change, draw) : isRest(workout) ? restCard() : h('section', { class: 'card lines' }, workoutRows(day, change, locked)),
      more.length > 0 && h('section', { class: 'card lines' }, more),
      h('button', { type: 'button', class: 'btn second', onClick: () => openPlan(draw) }, 'תוכנית האימונים שלי'));
    shown = day;
    refresh();
  };

  await draw();
  return screen;
}

const isRest = ({ type }) => !type || type === 'rest';
const workoutName = (workout) => (isRest(workout) ? 'יום מנוחה' : workout.title);
const workoutIcon = (workout) => (isRest(workout) || workout.skipped ? 'rest' : workout.type === 'strength' ? 'dumbbell' : 'walk');

// The week, with what each day has
const dayTiles = (days, date, onPick) => h('div', { class: 'day-tiles', role: 'group', 'aria-label': 'בחירת יום' }, days.map((day) =>
  h('button', { type: 'button', 'aria-pressed': String(day.date === date), 'aria-label': `יום ${DAY_NAMES[weekday(day.date)]}`, onClick: () => onPick(day.date) },
    icon(workoutIcon(day.workout)), h('span', {}, DAY_LETTERS[weekday(day.date)]))));

const restCard = () => h('section', { class: 'card rest-day' }, icon('rest'), h('p', {}, h('strong', {}, 'יום לנוח. '), 'גם המנוחה היא חלק מהתוכנית.'));

// A day of not feeling well. It does not count as missed, and nothing moves by itself.
const skippedCard = (day, change, draw) => h('section', { class: 'card stack' },
  h('p', {}, h('strong', {}, 'לא הרגשתי טוב. '), 'היום הזה לא נספר כאימון שהוחמץ. תרגישי טוב.'),
  h('div', { class: 'two' },
    h('button', { type: 'button', class: 'btn second', onClick: () => openLater(day, draw) }, 'לעשות ביום אחר'),
    h('button', { type: 'button', class: 'btn second', onClick: () => change((next) => { delete next.workout.skipped; }) }, 'ביטול הסימון')));

const minutesOf = ({ walk, yoga, others }) => walk?.minutes ?? yoga?.minutes ?? others?.[0]?.minutes;
const exercisesDone = ({ exercises = [] }) => {
  const list = exercises.filter((exercise) => !exercise.moved_to);
  return list.length ? `${list.filter((exercise) => exercise.done).length} מתוך ${list.length} תרגילים` : null;
};

// One line in "My day" for everything of today. It opens the workouts screen.
export function workoutLine(day) {
  const { workout } = day;
  const { workout_plan: plan } = state.profile;
  const isPhysio = plan.physio && physioDates(weekStart(day.date), plan.physio, state.profile.start_date).includes(day.date);
  const note = [
    workout.skipped ? 'לא הרגשתי טוב' : !isRest(workout) && (exercisesDone(workout) ?? (minutesOf(workout) && `${minutesOf(workout)} דקות`)),
    ...activitiesOn(plan, day.date).map(({ id, name, optional }) => `${name}${day.activities[id]?.done ? ' ✓' : optional ? ' (רשות)' : ''}`),
    isPhysio && `פיזיותרפיה${physioDone(day, plan.physio) ? ' ✓' : ''}`,
  ].filter(Boolean).join(' · ');
  return row({ lead: icon(workoutIcon(workout)), name: workoutName(workout), note, href: '#workouts', label: `האימון של היום: ${workoutName(workout)}. ${note}` },
    workoutDone(workout) ? h('span', { class: 'flower' }) : icon('chevron'));
}

const TREADMILL = 'הליכון';
const isBike = (extra) => /אופני/.test(extra ?? '');

// A future day can be viewed, and is filled in when it arrives
function workoutRows(day, change, locked) {
  const { workout } = day;
  return [
    ...workout.exercises.map((exercise) => exerciseRow(day, exercise, change, locked)),
    workout.extra && timedRow({
      name: workout.extra, minutes: Number.parseInt(workout.extra, 10) || null, done: workout.extra_done, locked,
      save: (minutes, done) => change(({ workout: next }) => {
        next.extra_done = done;
        if (minutes) next.extra = next.extra.replace(/^\d+/, String(minutes));
      }),
      ...(isBike(workout.extra) && {
        note: !workout.extra_done && !locked && 'אפשר להחליף בהליכון',
        swap: (values) => change((next) => addOther(next, { id: crypto.randomUUID(), name: TREADMILL, ...values, done: true }, 'extra')),
      }),
    }),
    workout.walk && plannedWalkRow(workout, change, locked),
    workout.yoga && timedRow({
      name: 'יוגה', note: workout.yoga.minutes ? `${workout.yoga.minutes} דקות` : null, minutes: workout.yoga.minutes ?? null, done: workout.yoga.done, locked,
      save: (minutes, done) => change(({ workout: next }) => { next.yoga = { done, minutes }; }),
    }),
    ...(workout.others ?? []).map((other) => {
      const { id, name, minutes, done, extra } = other;
      const save = (values) => change(({ workout: next }) => { Object.assign(next.others.find((item) => item.id === id), values); });
      const remove = { remove: () => deleteOther(change, id), removeText: isBike(extra) && !workout.extra ? 'לחזור לאופניים' : 'מחיקה' };
      if (isWalking(other)) return walkRow(other, { locked, ...remove, save: (values) => save({ ...values, done: true }), toggle: () => save({ done: !done }) });
      return timedRow({ name, note: walkText(other) || null, minutes, done, locked, ...remove, save: (newMinutes, isDone) => save({ minutes: newMinutes, done: isDone }) });
    }),
  ].filter(Boolean);
}

// Yoga, surfing and the like, next to the workout of the day
const activityRows = (day, change, locked) => activitiesOn(state.profile.workout_plan, day.date).map(({ id, name, optional }) => {
  const { minutes = null, done = false } = day.activities[id] ?? {};
  return timedRow({
    name, note: [optional && 'רשות', minutes && `${minutes} דקות`].filter(Boolean).join(' · '), minutes, done, locked,
    save: (newMinutes, isDone) => change((next) => { next.activities[id] = { minutes: newMinutes, done: isDone }; }),
  });
});

const doneBox = (name, done, onChange, locked) => h('span', { class: 'check-area' }, checkbox(`ביצעתי: ${name}`, done, onChange, { disabled: locked }));

// Something that is measured in minutes: a tap on the name changes how long it really took.
// swap: saves the treadmill instead of the bicycle, on this day only.
function timedRow({ name, note, minutes, done, locked, save, swap, remove, removeText = 'מחיקה' }) {
  const open = () => {
    let details = null;
    const input = numberInput(minutes, { min: '1', max: '600', step: '1', required: true, inputmode: 'numeric' });
    const fields = h('div', {});
    const pick = (id) => {
      details = id === 'treadmill' ? walkDetails({}, input) : null;
      fields.replaceChildren(details?.view ?? field('כמה דקות עשית', input));
    };
    pick('bike');
    const button = h('button', { type: 'submit', class: 'btn' }, 'שמירה וסימון וי');
    const submit = (event) => {
      event.preventDefault();
      busy(button, async () => { if (await (details ? swap(details.read()) : save(readNumber(input), true))) dialog.close(); });
    };
    const dialog = openSheet(swap ? 'מה עשית?' : name, h('form', { class: 'stack', onSubmit: submit },
      swap && choice('מה עשית?', [{ id: 'bike', name: 'אופניים' }, { id: 'treadmill', name: TREADMILL }], pick, 'bike'),
      fields, button,
      remove && removeButton(remove, removeText, () => dialog.close())));
  };
  return row({ lead: icon('clock'), name, note, disabled: locked, label: `${[name, note].filter(Boolean).join(', ')}. שינוי הדקות`, onClick: open },
    doneBox(name, done, () => save(minutes, !done), locked));
}

const removeButton = (remove, text, close) => h('button', { type: 'button', class: 'btn text', onClick: async () => { if (await remove()) close(); } }, text);

function walkDetails({ speed, incline, calories }, minutes) {
  const inputs = {
    minutes,
    speed: numberInput(speed, { max: '30' }),
    incline: numberInput(incline, { max: '30' }),
    calories: numberInput(calories, { max: '3000' }),
  };
  return {
    view: h('div', { class: 'two' }, field('זמן (דקות)', minutes), field('מהירות (קמ"ש)', inputs.speed), field('שיפוע', inputs.incline), field('קלוריות', inputs.calories)),
    read: () => Object.fromEntries(Object.entries(inputs).map(([name, input]) => [name, readNumber(input)])),
  };
}

function plannedWalkRow(workout, change, locked) {
  const { walk } = workout;
  const save = (values) => change((next) => { next.workout.walk = { ...next.workout.walk, ...values, planned: plannedMinutes(next.workout, state.profile.workout_plan) || null, done: true }; });
  const toggle = () => (walk.done ? change((next) => { next.workout.walk.done = false; }) : save({}));
  return walkRow({ name: 'הליכה', ...walk }, { save, toggle, locked });
}

function walkRow(walk, { save, toggle, locked, remove, removeText }) {
  const { name, done, extra } = walk;
  const text = [walkText(walk), isBike(extra) && !walk.speed && !walk.incline && 'במקום אופניים'].filter(Boolean).join(' · ');
  return row({ lead: icon('walk'), name, note: text, disabled: locked, label: `${name}, ${text}. שינוי הפרטים`, onClick: () => openWalk(walk, save, remove, removeText) },
    doneBox(name, done, toggle, locked));
}

function openWalk(walk, save, remove, removeText) {
  const details = walkDetails(walk, numberInput(walk.minutes, { max: '600' }));
  const button = h('button', { type: 'submit', class: 'btn' }, 'שמירה וסימון וי');
  const submit = (event) => {
    event.preventDefault();
    busy(button, async () => { if (await save(details.read())) { dialog.close(); toast(`${walk.name}: נשמר ✓`); } });
  };
  const dialog = openSheet(walk.name, h('form', { class: 'stack', onSubmit: submit }, details.view, button,
    remove && removeButton(remove, removeText, () => dialog.close())));
}

const dayName = (date) => `יום ${DAY_NAMES[weekday(date)]}, ${shortDate(date)}`;

// ---- Walking minutes to make up ----

const minutesText = (count) => (count === 1 ? 'דקה אחת' : `${count} דקות`);

// Minutes can be made up on any day, also on a day without a walk
function makeupRow(day, change) {
  const left = walkMinutesLeft(state.history, state.profile.workout_plan, today(), state.profile.start_date);
  const made = day.workout.makeup_minutes ?? null;
  if (!left && !made) return null;
  const note = left ? `נשארו ${minutesText(left)} השבוע` : 'הכול הושלם השבוע ✓';
  const open = () => {
    const input = numberInput(made, { min: '0', max: '600', step: '1', inputmode: 'numeric', required: !made });
    const button = h('button', { type: 'submit', class: 'btn' }, made ? 'עדכון' : 'רישום');
    const save = (event) => {
      event.preventDefault();
      busy(button, async () => {
        const minutes = readNumber(input);
        if (await change((next) => { next.workout.makeup_minutes = minutes || null; })) { dialog.close(); toast('הדקות נשמרו ✓'); }
      });
    };
    const dialog = openSheet('השלמת הליכה', h('form', { class: 'stack', onSubmit: save }, h('p', {}, `${note}.`),
      field('השלמתי, מעבר להליכה של היום (דקות)', input, 'אפשר גם להאריך הליכה אחרת. ביום ראשון מתחילים מחדש.'), button));
  };
  return row({ lead: icon('walk'), name: 'השלמת הליכה', note, onClick: open }, icon('chevron'));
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

// The workout plan of every week, edited inside the app: what each weekday has, the strength workouts
// and their exercises, and activities next to them. A change is from today on.
import { DAY_LETTERS, DAY_NAMES, today, weekStart } from '../calc.js';
import { editWorkoutPlan, state } from '../data.js';
import { busy, checkbox, field, h, icon, iconButton, numberInput, openFrom, openLive, openSheet, readNumber, row, saveFailed, toast } from '../ui.js';
import { targetOf } from '../coach.js';
import { exerciseThumb, pictureEditor } from '../exercise-photo.js';
import { OTHER_NAMES } from '../workout-edit.js';
import { choice } from './edit-workout.js';
import { exerciseInfo } from './exercise.js';

const REST = { type: 'rest', title: 'מנוחה' };
const TYPES = [{ id: 'strength', name: 'אימון כוח' }, { id: 'walk', name: 'הליכה' }, { id: 'other', name: 'משהו אחר' }, { id: 'rest', name: 'מנוחה' }];
const workoutsOf = (plan) => plan.rotation?.workouts ?? [];
const minutesInput = (value, props) => numberInput(value, { min: '1', max: '600', step: '1', inputmode: 'numeric', ...props });
// An activity that was taken out has no days. It stays in the plan, because the history shows its name.
const activitiesOf = (plan) => (plan.activities ?? []).filter(({ days }) => days.length);

const dayText = (day) => {
  if (day.type === 'strength') return ['אימון כוח', day.extra].filter(Boolean).join(' · ');
  const minutes = day.walk?.minutes ?? day.others?.[0]?.minutes;
  return [day.title, minutes && `${minutes} דקות`].filter(Boolean).join(' · ');
};

async function save(mutate) {
  try {
    await editWorkoutPlan(mutate);
    toast('התוכנית עודכנה ✓');
    return true;
  } catch (error) {
    console.error(error);
    saveFailed('התוכנית');
    return false;
  }
}

// draw: of the screen under the panel
export function openPlan(draw) {
  const change = async (mutate) => {
    const isSaved = await save(mutate);
    refresh();
    await draw();
    return isSaved;
  };
  const refresh = openLive('תוכנית האימונים שלי', () => {
    const { workout_plan: plan } = state.profile;
    const days = Array.from({ length: 7 }, (_, index) => plan.days?.[index] ?? REST);
    return [
      h('p', { class: 'small' }, 'שינוי כאן הוא לכל השבועות, מהיום והלאה. שינוי ליום אחד עושים במסך האימונים.'),
      h('section', { class: 'lines' }, days.map((day, index) =>
        row({ name: `יום ${DAY_NAMES[index]}`, note: dayText(day), onClick: () => openDay(index, day, change) }, icon('chevron')))),
      h('h3', {}, 'אימוני הכוח'),
      h('p', { class: 'small' }, 'הם מתחלפים ביניהם לפי הסדר, בימים שיש בהם אימון כוח.'),
      h('section', { class: 'lines' }, workoutsOf(plan).map((workout, index) =>
        row({ name: workout.title, note: `${workout.exercises.length} תרגילים`, onClick: () => openWorkout(index, change) }, icon('chevron')))),
      h('button', { type: 'button', class: 'btn second', onClick: () => openName(change) }, icon('plus'), 'אימון כוח נוסף'),
      h('h3', {}, 'פעילויות נוספות'),
      h('section', { class: 'lines' }, activitiesOf(plan).map((activity) =>
        row({ name: activity.name, note: activity.days.map((day) => DAY_LETTERS[day]).join(', '), onClick: () => openActivity(activity, change) }, icon('chevron')))),
      h('button', { type: 'button', class: 'btn second', onClick: () => openActivity(null, change) }, icon('plus'), 'פעילות קבועה, כמו יוגה'),
    ];
  });
}

// ---- A weekday ----

function openDay(index, day, change) {
  let type = ['strength', 'walk', 'rest'].includes(day.type) ? day.type : 'other';
  const [, extraMinutes, extraName] = /^(\d+) דק׳ (.+)$/.exec(day.extra ?? '') ?? [null, null, day.extra ?? ''];
  const walkMinutes = minutesInput(day.walk?.minutes ?? 30, { required: true });
  const incline = numberInput(day.walk?.incline ?? null, { max: '30' });
  const name = h('input', { type: 'text', maxlength: '60', required: true, placeholder: 'למשל: שיעור ריקוד' });
  name.value = type === 'other' ? day.title : '';
  const minutes = minutesInput(day.others?.[0]?.minutes ?? null);
  const extra = h('input', { type: 'text', maxlength: '40', placeholder: 'למשל: אופניים' });
  extra.value = extraName;
  const after = minutesInput(extraMinutes);
  const fields = h('div', { class: 'stack' });
  const show = () => fields.replaceChildren(...{
    strength: [h('div', { class: 'two' }, field('תוספת אחרי האימון', extra), field('כמה דקות?', after))],
    walk: [h('div', { class: 'two' }, field('כמה דקות?', walkMinutes), field('שיפוע (לא חובה)', incline))],
    other: [choice('סוג הפעילות', OTHER_NAMES.map((id) => ({ id, name: id })), (id) => { name.value = id; }), h('div', { class: 'two' }, field('שם', name), field('כמה דקות? (לא חובה)', minutes))],
    rest: [],
  }[type]);
  const read = () => {
    if (type === 'strength') {
      const text = extra.value.trim();
      const count = readNumber(after);
      return { type, title: 'אימון כוח', ...(text && { extra: count ? `${count} דק׳ ${text}` : text }) };
    }
    if (type === 'walk') {
      const slope = readNumber(incline);
      return { type, title: slope ? 'הליכה בשיפוע' : 'הליכה', walk: { minutes: readNumber(walkMinutes), ...(slope && { incline: slope }) } };
    }
    if (type === 'other') {
      const title = name.value.trim();
      return { type, title, others: [{ id: crypto.randomUUID(), name: title, minutes: readNumber(minutes) }] };
    }
    return REST;
  };
  const button = h('button', { type: 'submit', class: 'btn' }, 'שמירה');
  const submit = (event) => {
    event.preventDefault();
    if (type === 'strength' && !workoutsOf(state.profile.workout_plan).length) { toast('קודם מוסיפים אימון כוח לתוכנית.', true); return; }
    if (type === 'other' && !name.value.trim()) { name.value = ''; name.reportValidity(); return; }
    busy(button, async () => {
      const next = read();
      const isDone = await change((plan) => {
        plan.days = Array.from({ length: 7 }, (_, other) => (other === index ? next : plan.days?.[other] ?? REST));
      });
      if (isDone) dialog.close();
    });
  };
  show();
  const dialog = openSheet(`יום ${DAY_NAMES[index]}`, h('form', { class: 'stack', onSubmit: submit },
    choice('מה עושים ביום הזה', TYPES, (id) => { type = id; show(); }, type), fields, button));
}

// ---- A strength workout ----

const isTaken = (plan, title, but) => workoutsOf(plan).some((workout, index) => index !== but && workout.title === title);

function openName(change, index = null) {
  const workout = index === null ? null : workoutsOf(state.profile.workout_plan)[index];
  const name = h('input', { type: 'text', maxlength: '60', required: true, placeholder: 'למשל: כל הגוף' });
  name.value = workout?.title ?? '';
  const button = h('button', { type: 'submit', class: 'btn' }, 'שמירה');
  const submit = (event) => {
    event.preventDefault();
    const title = name.value.trim();
    if (!title) { name.value = ''; name.reportValidity(); return; }
    if (isTaken(state.profile.workout_plan, title, index)) { toast('כבר יש אימון בשם הזה.', true); return; }
    busy(button, async () => {
      const isDone = await change((plan) => {
        plan.rotation ??= { start: weekStart(today()), workouts: [] };
        if (workout) plan.rotation.workouts[index].title = title;
        else plan.rotation.workouts.push({ title, exercises: [] });
      });
      if (!isDone) return;
      dialog.close();
      if (!workout) openWorkout(workoutsOf(state.profile.workout_plan).length - 1, change);
    });
  };
  const dialog = openSheet(workout ? 'שם האימון' : 'אימון כוח חדש', h('form', { class: 'stack', onSubmit: submit }, field('שם', name), button));
}

function openWorkout(index, change) {
  const current = () => workoutsOf(state.profile.workout_plan)[index];
  let isGone = false;
  const edit = async (mutate) => {
    const isSaved = await change((plan) => mutate(plan.rotation.workouts[index].exercises, plan));
    refresh();
    return isSaved;
  };
  const move = (list, from) => list.splice(from - 1, 0, ...list.splice(from, 1));
  const refresh = openLive(current().title, (close) => {
    if (isGone || !current()) return null;
    const { workout_plan: plan } = state.profile;
    const isNeeded = workoutsOf(plan).length === 1 && plan.days?.some(({ type }) => type === 'strength');
    const remove = h('button', { type: 'button', class: 'btn cancel', onClick: () => {
      if (isNeeded) { toast('זה אימון הכוח היחיד. קודם משנים את ימי הכוח, או מוסיפים אימון אחר.', true); return; }
      confirm(`למחוק את ${current().title}?`, 'מה שכבר עשית נשאר בהיסטוריה.', async () => {
        isGone = await change((next) => { next.rotation.workouts.splice(index, 1); });
        if (isGone) close();
        return isGone;
      });
    } }, 'מחיקת האימון');
    return [
      h('ul', { class: 'rows' }, current().exercises.map((exercise, place) => {
        const { name } = exerciseInfo(exercise);
        const target = targetOf(plan, exercise);
        const up = iconButton('chevron', `להעלות: ${name}`, () => busy(up, () => edit((list) => move(list, place))), { class: 'icon-btn turn-up', disabled: place === 0 });
        const trash = iconButton('trash', `מחיקה: ${name}`, () => busy(trash, () => edit((list) => list.splice(place, 1))));
        return h('li', {}, h('span', { class: 'row-lead' }, exerciseThumb(exercise.exercise_id)),
          h('button', { type: 'button', class: 'meal-name', onClick: () => openNumbers(exercise, target, (values) => edit((list, next) => setTarget(list[place], values, next)), refresh) },
            h('span', { class: 'strong' }, name), h('small', {}, `${target.sets} סטים של ${target.reps}`)), up, trash);
      })),
      !current().exercises.length && h('p', {}, 'עוד אין תרגילים באימון הזה.'),
      h('button', { type: 'button', class: 'btn', onClick: () => openPicker(current(), (exercise) => edit((list) => list.push(exercise))) }, icon('plus'), 'הוספת תרגיל'),
      h('div', { class: 'two' }, h('button', { type: 'button', class: 'btn second', onClick: () => { close(); openFrom(() => openWorkout(index, change), () => openName(change, index)); } }, 'שינוי השם'), remove),
    ];
  });
}

function confirm(title, note, run) {
  const button = h('button', { type: 'button', class: 'btn', onClick: () => busy(button, async () => { if (await run()) dialog.close(); }) }, 'מחיקה');
  const dialog = openSheet(title, h('div', { class: 'stack' }, h('p', {}, note), button,
    h('button', { type: 'button', class: 'btn cancel', onClick: () => dialog.close() }, 'ביטול')));
}

const setsAndReps = ({ sets = 3, reps = 12 } = {}) => {
  const inputs = [numberInput(sets, { min: '1', max: '20', step: '1', required: true, inputmode: 'numeric' }), numberInput(reps, { min: '1', max: '200', step: '1', required: true, inputmode: 'numeric' })];
  return { view: h('div', { class: 'two' }, field('סטים', inputs[0]), field('חזרות', inputs[1])), read: () => ({ sets: readNumber(inputs[0]) || 3, reps: readNumber(inputs[1]) || 12 }) };
};

// A target that was set in the exercise itself comes before the one of the plan, so it changes too
function setTarget(exercise, values, plan) {
  Object.assign(exercise, values);
  const own = plan.coach?.[exercise.exercise_id];
  if (own) Object.assign(own, values);
}

function openNumbers(exercise, target, onSave, onClose) {
  const numbers = setsAndReps(target);
  const button = h('button', { type: 'submit', class: 'btn' }, 'שמירה');
  const dialog = openSheet(exerciseInfo(exercise).name, h('form', { class: 'stack', onSubmit: (event) => {
    event.preventDefault();
    busy(button, async () => { if (await onSave(numbers.read())) dialog.close(); });
  } }, pictureEditor(exercise.exercise_id), numbers.view, button), { onClose });
}

function openPicker(workout, onPick) {
  const taken = new Set(workout.exercises.map(({ exercise_id: id }) => id));
  const known = Object.entries(state.exercises).filter(([id]) => !taken.has(id)).sort(([, a], [, b]) => a.name.localeCompare(b.name, 'he'));
  const search = h('input', { type: 'text', maxlength: '60', placeholder: 'חיפוש, או שם של תרגיל חדש' });
  const numbers = setsAndReps();
  const list = h('ul', { class: 'rows' });
  const line = (id, name, label = name) => {
    const button = h('button', { type: 'button', class: 'meal-name', onClick: () => busy(button, async () => {
      if (await onPick({ exercise_id: id, ...numbers.read(), ...(!state.exercises[id] && { name }) })) dialog.close();
    }) }, h('span', { class: 'strong' }, label));
    return h('li', {}, h('span', { class: 'row-lead' }, exerciseThumb(id)), button);
  };
  const draw = () => {
    const text = search.value.trim();
    const isNew = text && !Object.values(state.exercises).some(({ name }) => name === text) && !taken.has(`custom:${text}`);
    list.replaceChildren(...known.filter(([, { name }]) => name.includes(text)).map(([id, { name }]) => line(id, name)),
      ...(isNew ? [line(`custom:${text}`, text, `תרגיל חדש: ${text}`)] : []));
  };
  search.addEventListener('input', draw);
  draw();
  const dialog = openSheet('איזה תרגיל להוסיף?', h('div', { class: 'stack' }, field('תרגיל', search), numbers.view, list));
}

// ---- Activities next to the workout ----

function openActivity(activity, change) {
  const name = h('input', { type: 'text', maxlength: '60', required: true, placeholder: 'למשל: יוגה' });
  name.value = activity?.name ?? '';
  const days = new Set(activity?.days ?? []);
  const optional = checkbox('רשות, לא חובה', (activity?.optional_days ?? []).length > 0, () => {});
  const pills = h('div', { class: 'pills', role: 'group', 'aria-label': 'באילו ימים' }, DAY_LETTERS.map((letter, day) => {
    const pill = h('button', { type: 'button', class: 'pill', 'aria-label': `יום ${DAY_NAMES[day]}`, 'aria-pressed': String(days.has(day)), onClick: () => {
      if (!days.delete(day)) days.add(day);
      pill.setAttribute('aria-pressed', String(days.has(day)));
    } }, letter);
    return pill;
  }));
  const store = (button, list) => busy(button, async () => {
    const isDone = await change((plan) => {
      plan.activities ??= [];
      const next = { name: name.value.trim(), days: list, optional_days: optional.checked ? list : [] };
      const found = plan.activities.find(({ id }) => id === activity?.id);
      if (found) Object.assign(found, next);
      else plan.activities.push({ id: crypto.randomUUID(), ...next });
    });
    if (isDone) dialog.close();
  });
  const button = h('button', { type: 'submit', class: 'btn' }, 'שמירה');
  const submit = (event) => {
    event.preventDefault();
    if (!name.value.trim()) { name.value = ''; name.reportValidity(); return; }
    if (!days.size) { toast('בחרי לפחות יום אחד.', true); return; }
    store(button, [...days].sort());
  };
  const remove = activity && h('button', { type: 'button', class: 'btn cancel', onClick: () => { name.value = activity.name; store(remove, []); } }, 'להוריד מהתוכנית');
  const dialog = openSheet(activity?.name ?? 'פעילות קבועה', h('form', { class: 'stack', onSubmit: submit },
    field('שם', name), pills, h('label', { class: 'line' }, optional, h('span', {}, 'רשות, לא חובה')), button, remove));
}

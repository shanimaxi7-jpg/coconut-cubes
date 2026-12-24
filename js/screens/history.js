// Past days: a list, and one day in a panel with its food, photos, workout, weight and chat
import { DAY_NAMES, DRINK, EXTRA, MEASURES, NIGHT, SLOTS, byTime, dayTotals, didSomething, eatenEntries, physioDone, shortDate, sumItems, timeText, today, weekday, workoutDone } from '../calc.js';
import { getDay, photoUrl, state } from '../data.js';
import { nutrition } from '../meal-view.js';
import { h, icon, openSheet, redraw } from '../ui.js';
import { exerciseNumbers } from './exercise.js';

const PAGE = 7;

const hasMeasurements = (row) => Object.keys(row.measurements ?? {}).length > 0;
const physioCount = (row) => Object.values(row.physio ?? {}).filter((exercise) => exercise.done).length;
const hasContent = (row) => row.food_log.length > 0 || row.weight !== null || hasMeasurements(row) || didSomething(row.workout) || row.workout?.skipped || physioCount(row) > 0 || activityLines(row).length > 0;
const activityLines = ({ activities }) => (state.profile.workout_plan.activities ?? []).filter(({ id }) => activities?.[id]?.done)
  .map(({ id, name }) => [name, activities[id].minutes && `${activities[id].minutes} דקות`].filter(Boolean).join(' · '));
const physioText = (row) => (physioDone(row, state.profile.workout_plan.physio) ? 'פיזיותרפיה ✓' : 'פיזיותרפיה חלקית');
const dayTitle = (date) => `יום ${DAY_NAMES[weekday(date)]}, ${shortDate(date)}`;

export function historyCard() {
  const rows = state.history.filter((row) => row.date < today() && hasContent(row));
  const card = h('section', { class: 'card' });
  let shown = PAGE;
  const draw = () => redraw(card,
    h('h2', {}, 'ימים קודמים'),
    rows.length
      ? h('ul', { class: 'rows' }, rows.slice(0, shown).map((row) => {
        const { calories } = dayTotals(row.food_log);
        const text = [row.food_log.length > 0 && `${Math.round(calories).toLocaleString('he-IL')} קלוריות`, row.workout?.skipped ? 'לא הרגשתי טוב' : workoutDone(row.workout) ? 'אימון ✓' : didSomething(row.workout) && 'אימון חלקי', ...activityLines(row), physioCount(row) > 0 && physioText(row), row.weight !== null && `${row.weight} ק"ג`, hasMeasurements(row) && 'היקפים'].filter(Boolean).join(' · ');
        return h('li', {}, h('button', { type: 'button', class: 'meal-name', 'aria-label': `${dayTitle(row.date)}. ${text}`, onClick: () => openDay(row.date) },
          h('span', { class: 'strong' }, dayTitle(row.date)), h('small', {}, text)), icon('chevron'));
      }))
      : h('p', {}, 'כאן יופיעו הימים שכבר עברו.'),
    rows.length > shown && h('button', { type: 'button', class: 'btn text', onClick: () => { shown += PAGE * 2; draw(); } }, 'עוד ימים'));
  draw();
  return card;
}

export const measurementsText = (values) => MEASURES.filter(({ id }) => Number.isFinite(values[id])).map(({ id, name }) => `${name} ${values[id]} ס"מ`).join(' · ');

// Also opened from the menu
export async function openDay(date) {
  const body = h('div', { class: 'stack' }, h('p', { role: 'status' }, 'טוען...'));
  openSheet(dayTitle(date), body);
  try {
    const day = await getDay(date);
    redraw(body,
      h('p', { class: 'strong' }, nutrition(roundTotals(dayTotals(day.food_log)))),
      day.weight !== null && h('p', {}, `שקילה: ${day.weight} ק"ג`),
      hasMeasurements(day) && h('p', {}, `היקפים: ${measurementsText(day.measurements)}`),
      ...[...SLOTS, EXTRA, NIGHT, DRINK].map((slot) => meal(slot, eatenEntries(day.food_log).filter((entry) => entry.slot === slot.id).sort(byTime))),
      workout(day),
      activityLines(day).map((line) => h('p', {}, `✓ ${line}`)),
      physioCount(day) > 0 && h('p', {}, physioText(day)),
      day.chat.length > 0 && h('details', {}, h('summary', {}, 'השיחה בצ׳אט'),
        day.chat.map((message) => h('p', { class: 'small' }, h('strong', {}, message.role === 'user' ? 'אני: ' : 'העוזר: '), message.text || '(תמונה)'))));
  } catch (error) {
    console.error(error);
    redraw(body, h('p', { class: 'error-text', role: 'alert' }, 'לא הצלחתי לטעון את היום הזה. בדקי את החיבור לאינטרנט ונסי שוב.'));
  }
}

const roundTotals = ({ calories, protein }) => ({ calories: Math.round(calories), protein: Math.round(protein) });

function meal(slot, entries) {
  if (!entries.length) return null;
  return h('section', {}, h('h3', {}, slot.name), entries.map((entry) => h('div', {},
    h('p', {}, entry.source !== 'skipped' && `${timeText(entry.time)} · `, entry.items.map((item) => (entry.cups ? `${item.name}, ${item.amount}` : item.name)).join(', ') || (entry.source === 'skipped' ? 'לא אכלתי' : 'ארוחה חופשית'), ' ',
      entry.items.length > 0 && h('small', {}, `(${nutrition(roundTotals(sumItems(entry.items)))})`), ' ',
      entry.estimated && h('span', { class: 'tag' }, 'הערכה'), ' ',
      entry.free_meal && h('span', { class: 'tag' }, 'לא נספר')),
    entry.photo_path && photo(entry.photo_path, slot.name))));
}

function photo(path, name) {
  const image = h('img', { class: 'photo', alt: `התמונה של הארוחה: ${name}` });
  photoUrl(path).then((url) => { image.src = url; }, () => image.replaceWith(h('small', {}, 'התמונה לא נטענה.')));
  return image;
}

function workout({ workout: done }) {
  if (!done.type || (done.type === 'rest' && !done.makeup_minutes)) return null;
  const { walk } = done;
  const lines = [
    ...(done.exercises ?? []).filter((exercise) => exercise.done).map((exercise) => `${state.exercises[exercise.exercise_id]?.name ?? exercise.name}: ${exerciseNumbers(exercise)}`),
    done.extra_done && done.extra,
    walk?.done && ['הליכה', walk.minutes && `${walk.minutes} דקות`, walk.speed && `${walk.speed} קמ"ש`, walk.incline && `שיפוע ${walk.incline}`, walk.calories && `${walk.calories} קלוריות`].filter(Boolean).join(' · '),
    done.yoga?.done && ['יוגה', done.yoga.minutes && `${done.yoga.minutes} דקות`].filter(Boolean).join(' · '),
    ...(done.others ?? []).filter((other) => other.done).map(({ name, minutes }) => [name, minutes && `${minutes} דקות`].filter(Boolean).join(' · ')),
    done.makeup_minutes && `השלמת הליכה · ${done.makeup_minutes} דקות`,
  ].filter(Boolean);
  return h('section', {}, h('h3', {}, done.title),
    lines.length ? h('ul', { class: 'list' }, lines.map((line) => h('li', {}, `✓ ${line}`))) : !done.skipped && h('p', {}, 'לא סומן אימון.'),
    done.skipped && h('p', {}, 'לא הרגשתי טוב.'));
}

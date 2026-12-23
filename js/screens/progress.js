import { addDays, physioDates, planDays, shortDate, today, weekPhysio, weekStart, weekSummary, weightProgress } from '../calc.js';
import { currentWeight, saveWeight, state, weights } from '../data.js';
import { busy, field, h, icon, iconButton, numberInput, openSheet, readNumber, redraw, saveFailed, screenHead, tabs, toast } from '../ui.js';
import { chart } from '../chart.js';
import { historyCard } from './history.js';
import { measurementsCard } from './measurements.js';
import { strengthCards } from './strength.js';

const PARTS = [{ id: 'weight', name: 'משקל' }, { id: 'measures', name: 'היקפים' }, { id: 'strength', name: 'כוח' }, { id: 'week', name: 'השבוע' }, { id: 'days', name: 'ימים' }];
let part = 'weight';

export async function renderProgress() {
  const screen = h('div', { class: 'screen compact' });
  let summaryStart = weekStart(today());

  const draw = () => {
    const points = weights();
    const { profile } = state;
    const { total, lost } = weightProgress(profile, currentWeight());
    const target = (iconName, name, value) => h('div', { class: 'card goal' }, icon(iconName), h('span', { class: 'small' }, name), h('strong', {}, value));
    const parts = {
      weight: () => [
        h('div', { class: 'two' },
          h('div', { class: 'card stat' }, h('span', { class: 'small' }, icon('scale'), 'משקל נוכחי'), h('strong', {}, `${currentWeight()} ק"ג`)),
          h('div', { class: 'card stat' }, h('span', { class: 'small' }, `מתוך ${total} ק"ג`), h('strong', {}, lost === 0 ? 'בלי שינוי' : `${Math.abs(lost)} ק"ג ${lost > 0 ? '↓' : '↑'}`))),
        h('section', { class: 'card' },
          points.length ? chart(points.map((point) => ({ date: point.date, value: point.weight })), { name: 'משקל', unit: 'ק"ג', target: profile.target_weight }) : h('p', {}, 'עוד אין שקילות. השקילה הראשונה תופיע כאן בגרף.')),
        h('div', { class: 'two' },
          h('button', { type: 'button', class: 'btn', onClick: () => openWeighing(draw) }, 'שקילה חדשה'),
          h('button', { type: 'button', class: 'btn second', disabled: !points.length, onClick: () => openSheet('כל השקילות', weighings(draw)) }, 'כל השקילות')),
        h('div', { class: 'three' },
          target('scale', 'משקל יעד', `${profile.target_weight} ק"ג`), target('arm', 'חלבון ביום', `${profile.protein_target} ג׳`), target('flame', 'קלוריות ביום', profile.calorie_target.toLocaleString('he-IL'))),
        trophy(profile),
      ],
      measures: () => [measurementsCard(draw)],
      strength: () => strengthCards(draw),
      week: () => [summary(summaryStart, (start) => { summaryStart = start; draw(); })],
      days: () => [historyCard()],
    };
    redraw(screen, screenHead('ההתקדמות שלי'), tabs('מה להציג', PARTS, part, (id) => { part = id; draw(); }), ...parts[part]());
  };

  draw();
  return screen;
}

function openWeighing(draw) {
  const date = h('input', { type: 'date', required: true, max: today() });
  date.value = today();
  const weight = numberInput(null, { min: '30', max: '250', required: true });
  const button = h('button', { type: 'submit', class: 'btn' }, 'שמירת שקילה');
  const save = (event) => {
    event.preventDefault();
    busy(button, async () => {
      try {
        await saveWeight(date.value, readNumber(weight));
        dialog.close();
        draw();
        toast('השקילה נשמרה ✓');
      } catch (error) {
        console.error(error);
        saveFailed('המשקל');
      }
    });
  };
  const dialog = openSheet('שקילה חדשה', h('form', { class: 'stack', onSubmit: save },
    h('div', { class: 'two' }, field('תאריך', date), field('משקל (ק"ג)', weight)),
    h('small', {}, 'מומלץ פעם בשבוע, ביום שישי בבוקר.'), button));
}

function weighings(draw) {
  const points = weights().reverse();
  const remove = (point, button) => busy(button, async () => {
    try {
      await saveWeight(point.date, null);
      button.closest('li').remove();
      toast('השקילה נמחקה');
    } catch (error) {
      console.error(error);
      saveFailed();
    }
    draw();
  });
  return h('ul', { class: 'rows' }, points.map((point) => h('li', {},
    h('span', {}, `${shortDate(point.date)}: ${point.weight} ק"ג`),
    h('button', { type: 'button', class: 'btn text', 'aria-label': `מחיקת השקילה מ-${shortDate(point.date)}`, onClick: (event) => remove(point, event.currentTarget) }, 'מחיקה'))));
}

function trophy({ goal_reached_at: reached, target_weight: target }) {
  return h('section', { class: reached ? 'card trophy reached' : 'card trophy' }, icon('trophy'),
    h('div', {}, h('h2', { class: 'h3' }, reached ? 'הגעת ליעד!' : 'הגביע מחכה לך'),
      h('p', {}, reached ? `שקלת ${target} ק"ג או פחות ב-${shortDate(reached)}.` : `הוא יהפוך לצהוב כשתגיעי ל-${target} ק"ג.`)));
}

function summary(start, onPick) {
  const now = today();
  const current = weekStart(now);
  const week = weekSummary(state.history, start, now, state.profile.workout_plan, state.profile.start_date);
  const first = state.profile.start_date ?? state.history.at(-1)?.date ?? now;
  const [from = start] = planDays(start, state.profile.start_date);
  const { physio } = state.profile.workout_plan;
  const change = week.weightChange;
  const weight = !week.weighed ? 'חסרה שקילה' : change === null ? 'שקילה ראשונה' : change === 0 ? 'בלי שינוי' : `${change < 0 ? 'ירידה' : 'עלייה'} של ${Math.abs(change)} ק"ג`;
  const line = (name, value) => h('li', {}, h('span', {}, name), h('strong', {}, value));
  return h('section', { class: 'card' },
    h('h2', {}, 'סיכום שבועי'),
    h('div', { class: 'week-nav' },
      iconButton('chevron', 'השבוע הקודם', () => onPick(addDays(start, -7)), { disabled: start <= weekStart(first), class: 'icon-btn flip' }),
      h('span', {}, `${shortDate(from)} עד ${shortDate(addDays(start, 6))}${start === current ? ' (השבוע)' : ''}`),
      iconButton('chevron', 'השבוע הבא', () => onPick(addDays(start, 7)), { disabled: start >= current })),
    h('ul', { class: 'rows' },
      line('אימונים שהושלמו', `${week.workouts} מתוך ${week.plannedWorkouts}`),
      physio && line('פיזיותרפיה', `${weekPhysio(state.history, start, physio)} מתוך ${physioDates(start, physio, state.profile.start_date).length}`),
      line('ממוצע קלוריות ליום', week.averageCalories === null ? 'אין עדיין נתונים' : week.averageCalories.toLocaleString('he-IL')),
      line('שינוי במשקל', weight)),
    week.averageCalories !== null && h('small', {}, [
      `הממוצע לפי ${week.loggedDays === 1 ? 'יום אחד שתועד' : `${week.loggedDays} ימים שתועדו`}.`,
      start === current && 'היום ייכנס כשהוא ייגמר.', week.freeMeal && 'הארוחה החופשית לא נספרת.'].filter(Boolean).join(' ')));
}

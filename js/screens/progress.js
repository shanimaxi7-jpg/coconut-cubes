import { addDays, chartGeometry, planDays, shortDate, today, weekStart, weekSummary, weightProgress } from '../calc.js';
import { currentWeight, saveWeight, state, weights } from '../data.js';
import { busy, field, h, icon, iconButton, numberInput, readNumber, redraw, saveFailed, svg, toast } from '../ui.js';
import { historyCard } from './history.js';

export async function renderProgress() {
  const screen = h('div', { class: 'stack' });
  let summaryStart = weekStart(today());

  const draw = () => {
    const points = weights();
    const { profile } = state;
    const { total, lost } = weightProgress(profile, currentWeight());
    const date = h('input', { type: 'date', required: true, max: today() });
    date.value = today();
    const weight = numberInput(null, { min: '30', max: '250', required: true });
    const button = h('button', { type: 'submit', class: 'btn' }, 'שמירת שקילה');
    const save = (event) => {
      event.preventDefault();
      busy(button, async () => {
        try {
          await saveWeight(date.value, readNumber(weight));
          draw();
          toast('השקילה נשמרה ✓');
        } catch (error) {
          console.error(error);
          saveFailed('המשקל');
        }
      });
    };
    const remove = async (point) => {
      try {
        await saveWeight(point.date, null);
        toast('השקילה נמחקה');
      } catch (error) {
        console.error(error);
        saveFailed();
      }
      draw();
    };

    redraw(screen,
      h('h1', { class: 'center' }, 'ההתקדמות שלי'),
      h('section', { class: 'card stack' },
        h('h2', {}, 'משקל (ק"ג)'),
        points.length ? chart(points, profile.target_weight) : h('p', {}, 'עוד אין שקילות. השקילה הראשונה תופיע כאן בגרף.'),
        h('p', {}, lost >= 0 ? `ירדתי ${lost} מתוך ${total} ק"ג` : `${-lost} ק"ג מעל המשקל ההתחלתי`)),
      trophy(profile),
      summary(summaryStart, (start) => { summaryStart = start; draw(); }),
      h('form', { class: 'card stack', onSubmit: save },
        h('h2', {}, 'שקילה חדשה'),
        h('div', { class: 'two' }, field('תאריך', date), field('משקל (ק"ג)', weight)),
        h('small', {}, 'מומלץ פעם בשבוע, ביום שישי בבוקר.'),
        button),
      points.length > 0 && h('details', { class: 'card' },
        h('summary', {}, 'כל השקילות'),
        h('ul', { class: 'rows' }, points.toReversed().map((point) => h('li', {},
          h('span', {}, `${shortDate(point.date)}: ${point.weight} ק"ג`),
          h('button', { type: 'button', class: 'btn text', 'aria-label': `מחיקת השקילה מ-${shortDate(point.date)}`, onClick: () => remove(point) }, 'מחיקה'))))),
      historyCard());
  };

  draw();
  return screen;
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
      line('ממוצע קלוריות ליום', week.averageCalories === null ? 'אין עדיין נתונים' : week.averageCalories.toLocaleString('he-IL')),
      line('שינוי במשקל', weight)),
    week.averageCalories !== null && h('small', {}, [
      `הממוצע לפי ${week.loggedDays === 1 ? 'יום אחד שתועד' : `${week.loggedDays} ימים שתועדו`}.`,
      start === current && 'היום ייכנס כשהוא ייגמר.', week.freeMeal && 'הארוחה החופשית לא נספרת.'].filter(Boolean).join(' ')));
}

function chart(points, target) {
  const box = { width: 340, height: 210, left: 34, right: 22, top: 12, bottom: 26 };
  const geometry = chartGeometry(points, target, box);
  const path = geometry.points.map((point) => `${point.x},${point.y}`).join(' ');
  const every = Math.ceil(points.length / 5);
  const last = points.at(-1);
  return h('figure', { class: 'chart' },
    svg('svg', { viewBox: `0 0 ${box.width} ${box.height}`, role: 'img', 'aria-label': `גרף משקל. שקילה אחרונה ${last.weight} ק"ג ב-${shortDate(last.date)}, היעד ${target} ק"ג` },
      geometry.ticks.map((tick) => [
        svg('line', { class: 'grid', x1: box.left, x2: box.width - box.right, y1: tick.y, y2: tick.y }),
        svg('text', { x: box.left - 8, y: tick.y + 4, 'text-anchor': 'end' }, String(tick.value)),
      ]).flat(),
      svg('line', { class: 'target-line', x1: box.left, x2: box.width - box.right, y1: geometry.targetY, y2: geometry.targetY }),
      svg('polyline', { class: 'weight-line', points: path }),
      geometry.points.map((point) => svg('circle', { class: 'dot', cx: point.x, cy: point.y, r: 4 })),
      geometry.points.filter((_, index) => (geometry.points.length - 1 - index) % every === 0)
        .map((point) => svg('text', { x: point.x, y: box.height - 6, 'text-anchor': 'middle' }, shortDate(point.date)))),
    h('figcaption', {}, h('span', { class: 'key solid' }, 'משקל'), h('span', { class: 'key dashed' }, `יעד, ${target} ק"ג`)));
}

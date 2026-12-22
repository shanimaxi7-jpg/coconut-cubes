import { chartGeometry, shortDate, today, weightProgress } from '../calc.js';
import { currentWeight, saveWeight, state, updateDay, weights } from '../data.js';
import { busy, field, h, numberInput, readNumber, redraw, saveFailed, svg, toast } from '../ui.js';

export async function renderProgress() {
  const screen = h('div', { class: 'stack' });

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
        await updateDay(point.date, (day) => { day.weight = null; });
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
      h('form', { class: 'card stack', onSubmit: save },
        h('h2', {}, 'שקילה חדשה'),
        h('div', { class: 'two' }, field('תאריך', date), field('משקל (ק"ג)', weight)),
        h('small', {}, 'מומלץ פעם בשבוע, ביום שישי בבוקר.'),
        button),
      points.length > 0 && h('details', { class: 'card' },
        h('summary', {}, 'כל השקילות'),
        h('ul', { class: 'rows' }, points.toReversed().map((point) => h('li', {},
          h('span', {}, `${shortDate(point.date)}: ${point.weight} ק"ג`),
          h('button', { type: 'button', class: 'btn text', 'aria-label': `מחיקת השקילה מ-${shortDate(point.date)}`, onClick: () => remove(point) }, 'מחיקה'))))));
  };

  draw();
  return screen;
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

// Body measurements: the last value and the change since the first one, a chart, and a new entry
import { MEASURES, measurePoints, round1, shortDate, today } from '../calc.js';
import { saveMeasurements, state } from '../data.js';
import { chart } from '../chart.js';
import { busy, field, h, numberInput, openSheet, readNumber, redraw, saveFailed, toast } from '../ui.js';
import { measurementsText } from './history.js';

let shown = MEASURES[0].id;

export function measurementsCard(onChange) {
  const card = h('section', { class: 'card stack' });

  const save = async (date, values, message) => {
    try {
      await saveMeasurements(date, values);
      toast(message);
      onChange();
      return true;
    } catch (error) {
      console.error(error);
      saveFailed('ההיקפים');
      return false;
    }
  };

  const draw = () => {
    const all = MEASURES.map((measure) => ({ ...measure, points: measurePoints(state.history, measure.id) })).filter(({ points }) => points.length);
    const current = all.find(({ id }) => id === shown) ?? all[0];
    const days = state.history.filter((row) => measurementsText(row.measurements ?? {}));
    redraw(card,
      h('h2', {}, 'היקפים (ס"מ)'),
      all.length
        ? h('ul', { class: 'rows' }, all.map(({ name, points }) => h('li', {}, h('span', {}, name), h('span', {}, h('strong', {}, String(points.at(-1).value)), ` ${changeText(points)}`))))
        : h('p', {}, 'עוד אין מדידות. המדידה הראשונה תהיה נקודת ההתחלה.'),
      all.some(({ points }) => points.length > 1) && [
        h('div', { class: 'pills', role: 'group', 'aria-label': 'איזה היקף להציג בגרף' }, all.map(({ id, name }) =>
          h('button', { type: 'button', class: 'pill', 'aria-label': `גרף ${name}`, 'aria-pressed': String(id === current.id), onClick: () => { shown = id; draw(); } }, id === current.id ? `✓ ${name}` : name))),
        chart(current.points, { name: current.name, unit: 'ס"מ' }),
      ],
      h('div', { class: 'two' },
        h('button', { type: 'button', class: 'btn', onClick: () => { const dialog = openSheet('מדידה חדשה', entryForm(save, () => dialog.close())); } }, 'מדידה חדשה'),
        h('button', { type: 'button', class: 'btn second', disabled: !days.length, onClick: () => {
          const dialog = openSheet('כל המדידות', h('ul', { class: 'rows' }, days.map((row) => h('li', {},
            h('span', {}, `${shortDate(row.date)}: ${measurementsText(row.measurements)}`),
            h('button', { type: 'button', class: 'btn text', 'aria-label': `מחיקת המדידות מ-${shortDate(row.date)}`, onClick: async () => { if (await save(row.date, null, 'המדידות נמחקו')) dialog.close(); } }, 'מחיקה')))));
        } }, 'כל המדידות')));
  };

  draw();
  return card;
}

function changeText(points) {
  if (points.length < 2) return '(מדידה ראשונה)';
  const change = round1(points.at(-1).value - points[0].value);
  if (change === 0) return '(בלי שינוי מההתחלה)';
  return `(${change < 0 ? 'ירידה' : 'עלייה'} של ${Math.abs(change)} מההתחלה)`;
}

function entryForm(save, close) {
  const date = h('input', { type: 'date', required: true, max: today() });
  date.value = today();
  const inputs = MEASURES.map(({ id, name }) => ({ id, name, input: numberInput(null, { min: '10', max: '250' }) }));
  const button = h('button', { type: 'submit', class: 'btn' }, 'שמירת היקפים');
  const submit = (event) => {
    event.preventDefault();
    const values = Object.fromEntries(inputs.map(({ id, input }) => [id, readNumber(input)]).filter(([, value]) => value !== null));
    if (!Object.keys(values).length) { toast('צריך למלא לפחות היקף אחד.', true); return; }
    busy(button, async () => { if (await save(date.value, values, 'ההיקפים נשמרו ✓')) close(); });
  };
  return h('form', { class: 'stack', onSubmit: submit },
    field('תאריך המדידה', date),
    h('div', { class: 'two' }, inputs.map(({ name, input }) => field(name, input))),
    h('small', {}, 'מומלץ פעם בשבוע, יחד עם השקילה, ובאותו מקום בכל פעם. אפשר למלא גם רק אחד.'),
    button);
}

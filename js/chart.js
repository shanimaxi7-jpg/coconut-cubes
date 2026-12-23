// The line chart of the progress screen
import { chartGeometry, shortDate } from './calc.js';
import { h, svg } from './ui.js';

// points: { date, value }, oldest first
export function chart(points, { name, unit, target = null }) {
  const box = { width: 340, height: 210, left: 34, right: 22, top: 12, bottom: 26 };
  const geometry = chartGeometry(points, target, box);
  const path = geometry.points.map((point) => `${point.x},${point.y}`).join(' ');
  const every = Math.ceil(points.length / 5);
  const last = points.at(-1);
  return h('figure', { class: 'chart' },
    svg('svg', { viewBox: `0 0 ${box.width} ${box.height}`, role: 'img', 'aria-label': `גרף ${name}. ${last.value} ${unit} ב-${shortDate(last.date)}${target === null ? '' : `, היעד ${target} ${unit}`}` },
      geometry.ticks.map((tick) => [
        svg('line', { class: 'grid', x1: box.left, x2: box.width - box.right, y1: tick.y, y2: tick.y }),
        svg('text', { x: box.left - 8, y: tick.y + 4, 'text-anchor': 'end' }, String(tick.value)),
      ]).flat(),
      target === null ? [] : svg('line', { class: 'target-line', x1: box.left, x2: box.width - box.right, y1: geometry.targetY, y2: geometry.targetY }),
      svg('defs', {}, svg('linearGradient', { id: 'under-line', x1: 0, x2: 0, y1: 0, y2: 1 },
        svg('stop', { offset: 0, class: 'from' }), svg('stop', { offset: 1, class: 'to' }))),
      svg('polygon', { class: 'area', points: `${geometry.points[0].x},${box.height - box.bottom} ${path} ${geometry.points.at(-1).x},${box.height - box.bottom}` }),
      svg('polyline', { class: 'weight-line', points: path }),
      geometry.points.map((point) => svg('circle', { class: 'dot', cx: point.x, cy: point.y, r: 4 })),
      geometry.points.filter((_, index) => (geometry.points.length - 1 - index) % every === 0)
        .map((point) => svg('text', { x: point.x, y: box.height - 6, 'text-anchor': 'middle' }, shortDate(point.date)))),
    h('figcaption', {}, h('span', { class: 'key solid' }, name), target !== null && h('span', { class: 'key dashed' }, `יעד, ${target} ${unit}`)));
}

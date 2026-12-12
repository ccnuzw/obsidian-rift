export const W = 1800;
export const H = 1200;

export const BASE = Object.freeze([
  Object.freeze({ x: 152, y: 1030 }),
  Object.freeze({ x: 1648, y: 170 }),
]);

const TOP_INTERIOR = [
  { x: 254, y: 686 },
  { x: 380, y: 405 },
  { x: 620, y: 245 },
  { x: 900, y: 208 },
  { x: 1290, y: 181 },
];

const mirror = ({ x, y }) => ({ x: W - x, y: H - y });

const top = [BASE[0], ...TOP_INTERIOR, BASE[1]].map(p => Object.freeze({ x: p.x, y: p.y }));
const bottom = top.map(mirror).reverse().map(p => Object.freeze(p));

export const LANES = Object.freeze([
  Object.freeze(top),
  Object.freeze(bottom),
]);

function routeMetrics(route) {
  const segments = [];
  let total = 0;
  for (let i = 0; i < route.length - 1; i += 1) {
    const a = route[i];
    const b = route[i + 1];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const length = Math.hypot(dx, dy);
    segments.push({ a, b, dx, dy, length, start: total });
    total += length;
  }
  return { segments, total };
}

const METRICS = LANES.map(routeMetrics);
const clamp01 = value => Math.max(0, Math.min(1, value));

export function lanePoint(index, progress, offset = 0) {
  const metrics = METRICS[index] || METRICS[0];
  const target = clamp01(progress) * metrics.total;
  let segment = metrics.segments[metrics.segments.length - 1];
  for (const candidate of metrics.segments) {
    if (target <= candidate.start + candidate.length) {
      segment = candidate;
      break;
    }
  }
  const local = segment.length > 0 ? (target - segment.start) / segment.length : 0;
  const x = segment.a.x + segment.dx * local;
  const y = segment.a.y + segment.dy * local;
  if (!offset || segment.length === 0) return { x, y };
  return {
    x: x - (segment.dy / segment.length) * offset,
    y: y + (segment.dx / segment.length) * offset,
  };
}

export function laneProgress(index, p) {
  const metrics = METRICS[index] || METRICS[0];
  let bestDistance2 = Infinity;
  let bestAlong = 0;
  for (const segment of metrics.segments) {
    const len2 = segment.length * segment.length;
    const relX = p.x - segment.a.x;
    const relY = p.y - segment.a.y;
    const t = len2 > 0 ? clamp01((relX * segment.dx + relY * segment.dy) / len2) : 0;
    const x = segment.a.x + segment.dx * t;
    const y = segment.a.y + segment.dy * t;
    const dx = p.x - x;
    const dy = p.y - y;
    const distance2 = dx * dx + dy * dy;
    if (distance2 < bestDistance2) {
      bestDistance2 = distance2;
      bestAlong = segment.start + segment.length * t;
    }
  }
  return metrics.total > 0 ? bestAlong / metrics.total : 0;
}

export const CAMPS = Object.freeze([
  Object.freeze({ x: 515, y: 850, name: '翠岩营地', boss: false }),
  Object.freeze({ x: 1285, y: 350, name: '赤脊营地', boss: false }),
  Object.freeze({ x: 900, y: 600, name: '镜渊守卫', boss: true }),
]);

export const OBSTACLES = Object.freeze([
  Object.freeze({ x: 292, y: 250, rx: 118, ry: 92 }),
  Object.freeze({ x: 486, y: 620, rx: 92, ry: 76 }),
  Object.freeze({ x: 646, y: 878, rx: 112, ry: 72 }),
  Object.freeze({ x: 760, y: 485, rx: 72, ry: 58 }),
  Object.freeze({ x: 1040, y: 715, rx: 72, ry: 58 }),
  Object.freeze({ x: 1154, y: 322, rx: 112, ry: 72 }),
  Object.freeze({ x: 1314, y: 580, rx: 92, ry: 76 }),
  Object.freeze({ x: 1508, y: 950, rx: 118, ry: 92 }),
  Object.freeze({ x: 876, y: 886, rx: 78, ry: 49 }),
  Object.freeze({ x: 924, y: 314, rx: 78, ry: 49 }),
]);

export const BUSHES = Object.freeze([
  Object.freeze({ x: 342, y: 560, rx: 58, ry: 34 }),
  Object.freeze({ x: 454, y: 780, rx: 64, ry: 38 }),
  Object.freeze({ x: 590, y: 520, rx: 70, ry: 38 }),
  Object.freeze({ x: 650, y: 770, rx: 72, ry: 40 }),
  Object.freeze({ x: 774, y: 666, rx: 58, ry: 34 }),
  Object.freeze({ x: 1026, y: 534, rx: 58, ry: 34 }),
  Object.freeze({ x: 1150, y: 430, rx: 72, ry: 40 }),
  Object.freeze({ x: 1210, y: 680, rx: 70, ry: 38 }),
  Object.freeze({ x: 1346, y: 420, rx: 64, ry: 38 }),
  Object.freeze({ x: 1458, y: 640, rx: 58, ry: 34 }),
]);

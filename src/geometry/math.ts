export interface Vec2 {
  x: number;
  y: number;
}

export type Primitive =
  | { kind: 'segment'; a: Vec2; b: Vec2 }
  | { kind: 'ray'; origin: Vec2; through: Vec2 }
  | { kind: 'line'; a: Vec2; b: Vec2 }
  | { kind: 'circle'; c: Vec2; r: number }
  | { kind: 'arc'; c: Vec2; r: number; from: Vec2; through: Vec2; to: Vec2 };

const dist = (p: Vec2, q: Vec2): number => Math.hypot(p.x - q.x, p.y - q.y);

export const distPointToSegment = (p: Vec2, a: Vec2, b: Vec2): number => {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const lenSq = abx * abx + aby * aby;
  if (lenSq === 0) return dist(p, a);
  let t = ((p.x - a.x) * abx + (p.y - a.y) * aby) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p.x - (a.x + t * abx), p.y - (a.y + t * aby));
};

export const distPointToRay = (p: Vec2, origin: Vec2, through: Vec2): number => {
  const dx = through.x - origin.x;
  const dy = through.y - origin.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return dist(p, origin);
  const t = ((p.x - origin.x) * dx + (p.y - origin.y) * dy) / lenSq;
  if (t < 0) return dist(p, origin);
  return Math.hypot(p.x - (origin.x + t * dx), p.y - (origin.y + t * dy));
};

export const distPointToLine = (p: Vec2, a: Vec2, b: Vec2): number => {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len === 0) return dist(p, a);
  return Math.abs((b.x - a.x) * (a.y - p.y) - (a.x - p.x) * (b.y - a.y)) / len;
};

const normalizeAngle = (angle: number): number => {
  const twoPi = Math.PI * 2;
  return ((angle % twoPi) + twoPi) % twoPi;
};

/** true nếu góc `angle` nằm trong cung ccw từ start đến end */
export const angleInRange = (angle: number, start: number, end: number): boolean => {
  const rel = normalizeAngle(angle - start);
  const span = normalizeAngle(end - start);
  return span === 0 ? true : rel <= span;
};

export const arcRangeOf = (
  c: Vec2,
  from: Vec2,
  through: Vec2,
  to: Vec2,
): { start: number; end: number } => {
  const aFrom = Math.atan2(from.y - c.y, from.x - c.x);
  const aThrough = Math.atan2(through.y - c.y, through.x - c.x);
  const aTo = Math.atan2(to.y - c.y, to.x - c.x);
  if (angleInRange(aThrough, aFrom, aTo)) return { start: aFrom, end: aTo };
  return { start: aTo, end: aFrom };
};

export const distPointToArc = (p: Vec2, arc: { c: Vec2; r: number; from: Vec2; through: Vec2; to: Vec2 }): number => {
  const dp = dist(p, arc.c);
  const angle = Math.atan2(p.y - arc.c.y, p.x - arc.c.x);
  const { start, end } = arcRangeOf(arc.c, arc.from, arc.through, arc.to);
  if (!angleInRange(angle, start, end)) {
    return Math.min(dist(p, arc.from), dist(p, arc.to));
  }
  return Math.abs(dp - arc.r);
};

export const distPointToPrimitive = (p: Vec2, prim: Primitive): number => {
  switch (prim.kind) {
    case 'segment':
      return distPointToSegment(p, prim.a, prim.b);
    case 'ray':
      return distPointToRay(p, prim.origin, prim.through);
    case 'line':
      return distPointToLine(p, prim.a, prim.b);
    case 'circle':
      return Math.abs(dist(p, prim.c) - prim.r);
    case 'arc':
      return distPointToArc(p, prim);
  }
};

export const pointOnPrimitive = (p: Vec2, prim: Primitive, eps = 1e-9): boolean =>
  distPointToPrimitive(p, prim) <= eps;

type LinearPrim =
  | { kind: 'line'; p0: Vec2; dir: Vec2; tMin: number; tMax: number }
  | { kind: 'ray'; p0: Vec2; dir: Vec2; tMin: number; tMax: number }
  | { kind: 'segment'; p0: Vec2; dir: Vec2; tMin: number; tMax: number };

const toLinear = (prim: Extract<Primitive, { kind: 'segment' | 'ray' | 'line' }>): LinearPrim => {
  switch (prim.kind) {
    case 'segment':
      return { kind: 'segment', p0: prim.a, dir: { x: prim.b.x - prim.a.x, y: prim.b.y - prim.a.y }, tMin: 0, tMax: 1 };
    case 'ray':
      return { kind: 'ray', p0: prim.origin, dir: { x: prim.through.x - prim.origin.x, y: prim.through.y - prim.origin.y }, tMin: 0, tMax: Infinity };
    case 'line':
      return { kind: 'line', p0: prim.a, dir: { x: prim.b.x - prim.a.x, y: prim.b.y - prim.a.y }, tMin: -Infinity, tMax: Infinity };
  }
};

const intersectLinearLinear = (A: LinearPrim, B: LinearPrim): Vec2[] => {
  const det = A.dir.x * B.dir.y - A.dir.y * B.dir.x;
  if (Math.abs(det) < 1e-12) return [];
  const rx = B.p0.x - A.p0.x;
  const ry = B.p0.y - A.p0.y;
  const t = (rx * B.dir.y - ry * B.dir.x) / det;
  const s = (rx * A.dir.y - ry * A.dir.x) / det;
  if (t < A.tMin || t > A.tMax || s < B.tMin || s > B.tMax) return [];
  return [{ x: A.p0.x + t * A.dir.x, y: A.p0.y + t * A.dir.y }];
};

const intersectLinearCircle = (L: LinearPrim, C: { c: Vec2; r: number }): Vec2[] => {
  const fx = L.p0.x - C.c.x;
  const fy = L.p0.y - C.c.y;
  const a = L.dir.x * L.dir.x + L.dir.y * L.dir.y;
  const b = 2 * (fx * L.dir.x + fy * L.dir.y);
  const c = fx * fx + fy * fy - C.r * C.r;
  let disc = b * b - 4 * a * c;
  if (a === 0) return [];
  // Tiếp tuyến: nghiệm kép về lý thuyết nhưng sai số làm disc hơi âm
  // → kẹp về 0 trong dung sai tương đối để giao tiếp tuyến × đường tròn vẫn có 1 điểm.
  if (disc < 0) {
    if (disc < -1e-9 * (b * b + Math.abs(4 * a * c))) return [];
    disc = 0;
  }
  const sqrtDisc = Math.sqrt(disc);
  const out: Vec2[] = [];
  const roots = disc === 0 ? [-b / (2 * a)] : [(-b - sqrtDisc) / (2 * a), (-b + sqrtDisc) / (2 * a)];
  for (const t of roots) {
    if (t >= L.tMin && t <= L.tMax) out.push({ x: L.p0.x + t * L.dir.x, y: L.p0.y + t * L.dir.y });
  }
  return out;
};

const intersectCircleCircle = (C1: { c: Vec2; r: number }, C2: { c: Vec2; r: number }): Vec2[] => {
  const dx = C2.c.x - C1.c.x;
  const dy = C2.c.y - C1.c.y;
  const d = Math.hypot(dx, dy);
  if (d === 0 || d > C1.r + C2.r || d < Math.abs(C1.r - C2.r)) return [];
  const a = (C1.r * C1.r - C2.r * C2.r + d * d) / (2 * d);
  const hSq = C1.r * C1.r - a * a;
  const h = Math.sqrt(Math.max(0, hSq));
  const mx = C1.c.x + (a * dx) / d;
  const my = C1.c.y + (a * dy) / d;
  return [
    { x: mx + (h * dy) / d, y: my - (h * dx) / d },
    { x: mx - (h * dy) / d, y: my + (h * dx) / d },
  ];
};

export const intersectPrimitives = (p1: Primitive, p2: Primitive): Vec2[] => {
  const isLinear = (p: Primitive): p is Extract<Primitive, { kind: 'segment' | 'ray' | 'line' }> =>
    p.kind === 'segment' || p.kind === 'ray' || p.kind === 'line';
  if (isLinear(p1) && isLinear(p2)) return intersectLinearLinear(toLinear(p1), toLinear(p2));
  if (isLinear(p1)) {
    if (p2.kind !== 'circle' && p2.kind !== 'arc') return [];
    return filterByCurve(intersectLinearCircle(toLinear(p1), p2), p2);
  }
  if (isLinear(p2)) {
    if (p1.kind !== 'circle' && p1.kind !== 'arc') return [];
    return filterByCurve(intersectLinearCircle(toLinear(p2), p1), p1);
  }
  const pts = intersectCircleCircle(curveOf(p1), curveOf(p2));
  return filterByCurve(filterByCurve(pts, p2), p1);
};

const curveOf = (p: Extract<Primitive, { kind: 'circle' | 'arc' }>): { c: Vec2; r: number } => ({
  c: p.c,
  r: p.r,
});

// Dung sai tương đối theo bán kính — tiếp điểm (nghiệm kép đã kẹp) lệch vòng cỡ 1e-6·r.
const filterByCurve = (pts: Vec2[], prim: Primitive): Vec2[] => {
  const scale = prim.kind === 'circle' || prim.kind === 'arc' ? Math.max(1, prim.r) : 1;
  return pts.filter((pt) => pointOnPrimitive(pt, prim, 1e-5 * scale));
};

/** true nếu 3 điểm thẳng hàng (diện tích tam giác ≈ 0). */
export const isCollinear = (a: Vec2, b: Vec2, c: Vec2, eps = 1e-7): boolean =>
  Math.abs((b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y)) < eps;

/**
 * GĐ12: đơn giản hóa polyline bằng Ramer–Douglas–Peucker — luôn giữ điểm
 * đầu/cuối, đệ quy bỏ các điểm lệch ≤ epsilon khỏi đoạn nối hai mốc.
 * Dùng cho nét vẽ tự do: ít điểm hơn nhưng vẫn giữ hình dáng nét tay.
 */
export const simplifyPolyline = (pts: readonly Vec2[], eps = 0.02): Vec2[] => {
  if (pts.length <= 2) return [...pts];
  const first = pts[0];
  const last = pts[pts.length - 1];
  let maxDist = -1;
  let index = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const d = distPointToSegment(pts[i], first, last);
    if (d > maxDist) {
      maxDist = d;
      index = i;
    }
  }
  if (maxDist > eps) {
    const left = simplifyPolyline(pts.slice(0, index + 1), eps);
    const right = simplifyPolyline(pts.slice(index), eps);
    return [...left.slice(0, -1), ...right];
  }
  return [first, last];
};

export const circumcircleOf = (
  a: Vec2,
  b: Vec2,
  c: Vec2,
): { c: Vec2; r: number } | null => {
  const d = 2 * (a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y));
  if (Math.abs(d) < 1e-12) return null;
  const aSq = a.x * a.x + a.y * a.y;
  const bSq = b.x * b.x + b.y * b.y;
  const cSq = c.x * c.x + c.y * c.y;
  const ux = (aSq * (b.y - c.y) + bSq * (c.y - a.y) + cSq * (a.y - b.y)) / d;
  const uy = (aSq * (c.x - b.x) + bSq * (a.x - c.x) + cSq * (b.x - a.x)) / d;
  const center = { x: ux, y: uy };
  return { c: center, r: dist(center, a) };
};

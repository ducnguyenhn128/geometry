import type { CreationRecord } from '../engine/types';
import { arcRangeOf, circumcircleOf, type Vec2 } from '../geometry/math';
import { fmtTikZNumber, labelPosWord } from './format';
import { escapeLatexText, latexMathSymbols } from './names';
import {
  blockComment,
  emitPointDef,
  isVisible,
  mustRec,
  POINT_FAMILY,
  pointName,
  styleColorName,
  styleOf,
  type Ctx,
} from './context';
import { collectDot } from './macro-repr';
import { formatNumber } from '../utils/math';

const normAngle = (a: number): number => {
  const T = Math.PI * 2;
  return ((a % T) + T) % T;
};

const deg = (rad: number): number => (rad * 180) / Math.PI;

const scaleFactor = (ctx: Ctx): number => (ctx.opts.scale > 0 ? ctx.opts.scale : 1);

/** Hai tiếp điểm từ điểm ngoài tới đường tròn (tâm c, bán kính r). */
export const tangentContactPoints = (
  c: Vec2,
  r: number,
  e: Vec2,
): [Vec2, Vec2] => {
  const dx = e.x - c.x;
  const dy = e.y - c.y;
  const d = Math.hypot(dx, dy);
  if (d <= r || d === 0) return [e, e];
  const a = (r * r) / d;
  const h = Math.sqrt(Math.max(0, r * r - a * a));
  const mx = c.x + (a * dx) / d;
  const my = c.y + (a * dy) / d;
  return [
    { x: mx + (h * dy) / d, y: my - (h * dx) / d },
    { x: mx - (h * dy) / d, y: my + (h * dx) / d },
  ];
};

/**
 * Tiếp điểm của tiếp tuyến `tangentto` theo `params.index` — khớp JSXGraph.
 * Đã đối chiếu số với JSXGraph và tkz-euclide 5.13c: index 0 của JSXGraph là
 * nghiệm THỨ HAI của tangentContactPoints (= 	kzGetSecondPoint), index 1 là
 * nghiệm thứ nhất. (Trước đây map ngược → giao điểm/đoạn nối tiếp điểm lệch nhánh.)
 */
export const tangentContactForIndex = (c: Vec2, r: number, e: Vec2, index: number): Vec2 => {
  const [t1, t2] = tangentContactPoints(c, r, e);
  return index === 1 ? t1 : t2;
};

const strokeOptsCoord = (ctx: Ctx, rec: CreationRecord): string => {
  const st = styleOf(rec);
  const parts: string[] = [];
  const color = styleColorName(ctx, st.strokeColor);
  if (color) parts.push(`color=${color}`);
  if (st.dash !== undefined && st.dash !== 0) parts.push('dashed');
  if (typeof st.strokeWidth === 'number' && st.strokeWidth >= 3) parts.push('thick');
  return parts.length > 0 ? `[${parts.join(',')}]` : '';
};

const fillOptsCoord = (ctx: Ctx, rec: CreationRecord): string => {
  const st = styleOf(rec);
  const color = styleColorName(ctx, st.fillColor, { allowTheme: true });
  const opacity = typeof st.fillOpacity === 'number' ? st.fillOpacity : undefined;
  return `[fill=${color ?? 'blue!20'},fill opacity=${fmtTikZNumber(opacity ?? 0.25)}]`;
};

/** Đường vô hạn qua p theo hướng đơn vị d, kéo dài k mỗi phía. */
const infiniteLineDraw = (ctx: Ctx, opts: string, p: Vec2, dir: Vec2): void => {
  // Trước đây kéo cố định ±8 quanh p → hình rộng (nhiều điểm) bị đường cụt,
  // không đi qua hết các điểm của nó. Giờ phủ toàn bộ khung hình + lề.
  const d = unit(dir);
  const box = figureBounds(ctx, p);
  const margin = 0.1 * Math.max(box.maxX - box.minX, box.maxY - box.minY) + 0.5;
  let tMin = Infinity;
  let tMax = -Infinity;
  for (const cx of [box.minX, box.maxX]) {
    for (const cy of [box.minY, box.maxY]) {
      const t = (cx - p.x) * d.x + (cy - p.y) * d.y;
      tMin = Math.min(tMin, t);
      tMax = Math.max(tMax, t);
    }
  }
  tMin -= margin;
  tMax += margin;
  ctx.drawLines.push(
    `\\draw${opts} (${fmtTikZNumber(p.x + d.x * tMin)},${fmtTikZNumber(p.y + d.y * tMin)}) -- (${fmtTikZNumber(p.x + d.x * tMax)},${fmtTikZNumber(p.y + d.y * tMax)});`,
  );
};

/** Khung bao mọi điểm + đường tròn của hình (tọa độ đã scale), luôn chứa `seed`. */
const figureBounds = (
  ctx: Ctx,
  seed: Vec2,
): { minX: number; minY: number; maxX: number; maxY: number } => {
  const box = { minX: seed.x, minY: seed.y, maxX: seed.x, maxY: seed.y };
  const add = (x: number, y: number): void => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    box.minX = Math.min(box.minX, x);
    box.minY = Math.min(box.minY, y);
    box.maxX = Math.max(box.maxX, x);
    box.maxY = Math.max(box.maxY, y);
  };
  for (const rec of ctx.byUid.values()) {
    try {
      if (POINT_FAMILY.has(rec.elType)) {
        const q = ctx.resolve(rec.uid);
        add(q.x, q.y);
      } else if (rec.elType === 'circle') {
        const c = centerOfCircleCoord(ctx, rec);
        const r = radiusOfCircleCoord(ctx, rec);
        add(c.x - r, c.y - r);
        add(c.x + r, c.y + r);
      }
    } catch {
      // bản ghi không giải được tọa độ — bỏ qua, không chặn xuất
    }
  }
  return box;
};

const unit = (d: Vec2): Vec2 => {
  const l = Math.hypot(d.x, d.y) || 1;
  return { x: d.x / l, y: d.y / l };
};

const sub = (ctx: Ctx, u: string, v: string): Vec2 => {
  const a = ctx.resolve(u);
  const b = ctx.resolve(v);
  return { x: b.x - a.x, y: b.y - a.y };
};

const centerOfCircleCoord = (ctx: Ctx, rec: CreationRecord): Vec2 => {
  if (rec.jxgType === 'circumcircle') {
    const [a, b, c] = rec.parentIds.map((id) => ctx.resolve(id));
    const cc = circumcircleOf(a, b, c);
    if (!cc) throw new Error('Ba điểm thẳng hàng');
    return cc.c;
  }
  return ctx.resolve(rec.parentIds[0]);
};

const radiusOfCircleCoord = (ctx: Ctx, rec: CreationRecord): number => {
  const c = centerOfCircleCoord(ctx, rec);
  const boundId =
    rec.jxgType === 'circumcircle' ? rec.parentIds[0] : rec.parentIds[1];
  const b = ctx.resolve(boundId);
  return Math.hypot(b.x - c.x, b.y - c.y);
};

/** Hướng của đường dựng (vuông góc/song song/phân giác/tiếp tuyến). */
const lineDirection = (ctx: Ctx, rec: CreationRecord): Vec2 => {
  switch (rec.elType) {
    case 'segment':
    case 'line':
    case 'ray':
      return unit(sub(ctx, rec.parentIds[0], rec.parentIds[1]));
    case 'perpendicular': {
      // Đường gốc có thể là đường dựng (song song, tiếp tuyến…) — lấy hướng đệ quy,
      // không giả định parentIds[0..1] là 2 điểm.
      const d = unit(lineDirection(ctx, mustRec(ctx, rec.parentIds[0])));
      return unit({ x: -d.y, y: d.x });
    }
    case 'tangent': {
      const circleRec = mustRec(ctx, rec.parentIds[0]);
      const center = centerOfCircleCoord(ctx, circleRec);
      let contact = ctx.resolve(rec.parentIds[1]);
      if (rec.jxgType === 'tangentto') {
        const r = radiusOfCircleCoord(ctx, circleRec);
        contact = tangentContactForIndex(center, r, contact, Number(rec.params.index ?? 0));
      }
      return unit({ x: contact.y - center.y, y: -(contact.x - center.x) });
    }
    case 'parallel':
      return unit(lineDirection(ctx, mustRec(ctx, rec.parentIds[0])));
    case 'bisector': {
      const u1 = unit(sub(ctx, rec.parentIds[1], rec.parentIds[0]));
      const u2 = unit(sub(ctx, rec.parentIds[1], rec.parentIds[2]));
      return unit({ x: u1.x + u2.x, y: u1.y + u2.y });
    }
    case 'perpbisector': {
      const d = unit(sub(ctx, rec.parentIds[0], rec.parentIds[1]));
      return unit({ x: -d.y, y: d.x });
    }
    default:
      return { x: 1, y: 0 };
  }
};

/** Điểm mốc để kẻ đường vô hạn qua đó. */
const anchorPointOfLine = (ctx: Ctx, rec: CreationRecord): Vec2 => {
  if (rec.elType === 'perpbisector') {
    return ctx.resolve(String(rec.params.midpointUid));
  }
  if (rec.elType === 'bisector') {
    return ctx.resolve(rec.parentIds[1]);
  }
  return ctx.resolve(rec.parentIds[rec.parentIds.length - 1]);
};

const angleValueDeg = (s: Vec2, v: Vec2, e: Vec2): number => {
  const d1x = s.x - v.x;
  const d1y = s.y - v.y;
  const d2x = e.x - v.x;
  const d2y = e.y - v.y;
  const denom = (Math.hypot(d1x, d1y) || 1) * (Math.hypot(d2x, d2y) || 1);
  const cos = (d1x * d2x + d1y * d2y) / denom;
  return (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI;
};

/** Cung qua 3 điểm: tâm ngoại tiếp + khoảng góc CCW chứa điểm giữa. */
const emitArcCoord = (ctx: Ctx, rec: CreationRecord): void => {
  if (!isVisible(rec)) return;
  const ids = rec.parentIds;
  const s = ctx.resolve(ids[0]);
  const m = ctx.resolve(ids[1]);
  const e = ctx.resolve(ids[2]);
  const cc = circumcircleOf(s, m, e);
  if (!cc) throw new Error('Cung qua 3 điểm thẳng hàng');
  const { start } = arcRangeOf(cc.c, s, m, e);
  const aS = Math.atan2(s.y - cc.c.y, s.x - cc.c.x);
  const firstIsS = Math.abs(normAngle(start - aS)) < 1e-6;
  const p0 = firstIsS ? s : e;
  const endPt = firstIsS ? e : s;
  const aEnd = Math.atan2(endPt.y - cc.c.y, endPt.x - cc.c.x);
  const a0 = deg(start);
  let sweep = deg(normAngle(aEnd - start));
  if (sweep <= 0.0001) sweep += 360;
  ctx.drawLines.push(
    `\\draw${strokeOptsCoord(ctx, rec)} (${fmtTikZNumber(p0.x)},${fmtTikZNumber(p0.y)}) arc[start angle=${fmtTikZNumber(a0)},end angle=${fmtTikZNumber(a0 + sweep)},radius=${fmtTikZNumber(cc.r)}];`,
  );
};

/** Sector fill nhỏ tại đỉnh góc (mô phỏng element angle của app). */
const emitAngleSectorCoord = (ctx: Ctx, rec: CreationRecord): void => {
  if (!isVisible(rec)) return;
  const [sId, vId, eId] = rec.parentIds;
  const s = ctx.resolve(sId);
  const v = ctx.resolve(vId);
  const e = ctx.resolve(eId);
  const r = 0.5 * scaleFactor(ctx);
  const t1 = Math.atan2(s.y - v.y, s.x - v.x);
  const sweep = normAngle(Math.atan2(e.y - v.y, e.x - v.x) - t1);
  const p1 = { x: v.x + r * Math.cos(t1), y: v.y + r * Math.sin(t1) };
  ctx.drawLines.push(
    `\\fill[blue!30,fill opacity=.35] (${fmtTikZNumber(v.x)},${fmtTikZNumber(v.y)}) -- (${fmtTikZNumber(p1.x)},${fmtTikZNumber(p1.y)}) arc[start angle=${fmtTikZNumber(deg(t1))},end angle=${fmtTikZNumber(deg(t1) + deg(sweep))},radius=${fmtTikZNumber(r)}] -- cycle;`,
  );
};

/**
 * GĐ8: dispatcher dấu góc — right-angle (theo params.role hoặc góc ≈90°, khớp
 * canvas JSXGraph) vẽ ô vuông nhỏ, còn lại sector như cũ.
 */
const emitAngleMarkCoord = (ctx: Ctx, rec: CreationRecord): void => {
  const [sId, vId, eId] = rec.parentIds;
  const s = ctx.resolve(sId);
  const v = ctx.resolve(vId);
  const e = ctx.resolve(eId);
  if (rec.params.role !== 'right-angle' && Math.abs(angleValueDeg(s, v, e) - 90) >= 1) {
    emitAngleSectorCoord(ctx, rec);
    return;
  }
  if (!isVisible(rec)) return;
  const r = 0.35 * scaleFactor(ctx);
  const l1 = Math.hypot(s.x - v.x, s.y - v.y) || 1;
  const l2 = Math.hypot(e.x - v.x, e.y - v.y) || 1;
  const u1 = { x: (s.x - v.x) / l1, y: (s.y - v.y) / l1 };
  const u2 = { x: (e.x - v.x) / l2, y: (e.y - v.y) / l2 };
  const p1 = { x: v.x + r * u1.x, y: v.y + r * u1.y };
  const pm = { x: v.x + r * (u1.x + u2.x), y: v.y + r * (u1.y + u2.y) };
  const p2 = { x: v.x + r * u2.x, y: v.y + r * u2.y };
  ctx.drawLines.push(
    `\\draw${strokeOptsCoord(ctx, rec)} (${fmtTikZNumber(p1.x)},${fmtTikZNumber(p1.y)}) -- (${fmtTikZNumber(pm.x)},${fmtTikZNumber(pm.y)}) -- (${fmtTikZNumber(p2.x)},${fmtTikZNumber(p2.y)});`,
  );
};

const emitTextOrMeasurementCoord = (ctx: Ctx, rec: CreationRecord): void => {
  const kind = rec.params.kind as string | undefined;
  const colorOpt = (() => {
    const color = styleColorName(ctx, styleOf(rec).strokeColor);
    return color ? `[color=${color}]` : '';
  })();
  if (kind === 'length') {
    if (!ctx.opts.measurements || !isVisible(rec)) return;
    const seg = mustRec(ctx, rec.parentIds[0]);
    const p1 = ctx.resolve(seg.parentIds[0]);
    const p2 = ctx.resolve(seg.parentIds[1]);
    const inv = 1 / scaleFactor(ctx);
    const value = formatNumber(
      Math.hypot((p1.x - p2.x) * inv, (p1.y - p2.y) * inv),
      2,
    );
    ctx.drawLines.push(
      `\\node${colorOpt} at (${fmtTikZNumber((p1.x + p2.x) / 2)},${fmtTikZNumber((p1.y + p2.y) / 2)}) {$${value}$};`,
    );
    return;
  }
  if (kind === 'angle') {
    if (!ctx.opts.measurements || !isVisible(rec)) return;
    const armUids = rec.params.armUids as string[] | undefined;
    if (!armUids || armUids.length !== 3) return;
    const [s, v, e] = armUids.map((id) => ctx.resolve(id));
    const degV = angleValueDeg(s, v, e);
    const d1 = { x: s.x - v.x, y: s.y - v.y };
    const d2 = { x: e.x - v.x, y: e.y - v.y };
    const l1 = Math.hypot(d1.x, d1.y) || 1;
    const l2 = Math.hypot(d2.x, d2.y) || 1;
    const sum = { x: d1.x / l1 + d2.x / l2, y: d1.y / l1 + d2.y / l2 };
    const len = Math.hypot(sum.x, sum.y);
    const dir =
      len < 1e-6 ? { x: -d1.y / l1, y: d1.x / l1 } : { x: sum.x / len, y: sum.y / len };
    const rad = 0.7 * scaleFactor(ctx);
    ctx.drawLines.push(
      `\\node${colorOpt} at (${fmtTikZNumber(v.x + dir.x * rad)},${fmtTikZNumber(v.y + dir.y * rad)}) {$${formatNumber(degV, 1)}^{\\circ}$};`,
    );
    return;
  }
  if (!isVisible(rec)) return;
  const sc = scaleFactor(ctx);
  const x = Number(rec.params.x ?? 0) * sc;
  const y = Number(rec.params.y ?? 0) * sc;
  const content = latexMathSymbols(escapeLatexText(String(rec.params.content ?? '')));
  ctx.drawLines.push(`\\node${colorOpt}[anchor=west] at (${fmtTikZNumber(x)},${fmtTikZNumber(y)}) {${content}};`);
};

const emitTickCoord = (ctx: Ctx, rec: CreationRecord): void => {
  if (!ctx.opts.measurements || !isVisible(rec)) return;
  const seg = mustRec(ctx, rec.parentIds[0]);
  const count = Math.max(1, Math.min(3, Number(rec.params.count ?? 1)));
  const p1 = ctx.resolve(seg.parentIds[0]);
  const p2 = ctx.resolve(seg.parentIds[1]);
  const len = Math.hypot(p2.x - p1.x, p2.y - p1.y) || 1;
  const ux = (p2.x - p1.x) / len;
  const uy = (p2.y - p1.y) / len;
  const nx = -uy;
  const ny = ux;
  const spacing = 0.12 * scaleFactor(ctx);
  const half = 0.09 * scaleFactor(ctx);
  for (let i = 0; i < count; i++) {
    const off = (i - (count - 1) / 2) * spacing;
    const cx = (p1.x + p2.x) / 2 + ux * off;
    const cy = (p1.y + p2.y) / 2 + uy * off;
    ctx.drawLines.push(
      `\\draw (${fmtTikZNumber(cx - nx * half)},${fmtTikZNumber(cy - ny * half)}) -- (${fmtTikZNumber(cx + nx * half)},${fmtTikZNumber(cy + ny * half)});`,
    );
  }
};

/** Tiếp tuyến: trên vòng = vuông góc bán kính tại P; ngoài = tiếp điểm tính số. */
const emitTangentCoord = (ctx: Ctx, rec: CreationRecord): void => {
  if (!isVisible(rec)) return;
  const circleRec = mustRec(ctx, rec.parentIds[0]);
  const center = centerOfCircleCoord(ctx, circleRec);
  const r = radiusOfCircleCoord(ctx, circleRec);
  const p = ctx.resolve(rec.parentIds[1]);
  if (rec.jxgType === 'tangentto') {
    const idx = Number(rec.params.index ?? 0);
    const contact = tangentContactForIndex(center, r, p, idx);
    const d = unit({ x: contact.y - center.y, y: -(contact.x - center.x) });
    infiniteLineDraw(ctx, strokeOptsCoord(ctx, rec), contact, d);
  } else {
    const d = unit({ x: p.y - center.y, y: -(p.x - center.x) });
    infiniteLineDraw(ctx, strokeOptsCoord(ctx, rec), p, d);
  }
};

/** Phát mã pure-TikZ cho MỘT record. */
export const emitCoordinateRecord = (ctx: Ctx, rec: CreationRecord): void => {
  // GĐ12: nét vẽ tự do — bỏ qua ở cả hai mode TikZ (chốt thiết kế).
  if (rec.elType === 'stroke') return;
  blockComment(ctx, rec);
  switch (rec.elType) {
    case 'point':
    case 'glider':
    case 'midpoint':
    case 'intersection': {
      if (!rec.name) break;
      const p = ctx.resolve(rec.uid);
      emitPointDef(ctx, rec.name, p);
      collectDot(ctx, rec, p);
      break;
    }
    case 'segment': {
      if (!isVisible(rec)) break;
      const [a, b] = [pointName(ctx, rec.parentIds[0]), pointName(ctx, rec.parentIds[1])];
      ctx.drawLines.push(`\\draw${strokeOptsCoord(ctx, rec)} (${a}) -- (${b});`);
      break;
    }
    case 'line': {
      if (!isVisible(rec)) break;
      const p = ctx.resolve(rec.parentIds[0]);
      infiniteLineDraw(ctx, strokeOptsCoord(ctx, rec), p, unit(lineDirection(ctx, rec)));
      break;
    }
    case 'ray': {
      if (!isVisible(rec)) break;
      const p = ctx.resolve(rec.parentIds[0]);
      const q = ctx.resolve(rec.parentIds[1]);
      const end = { x: p.x + (q.x - p.x) * 3, y: p.y + (q.y - p.y) * 3 };
      ctx.drawLines.push(
        `\\draw${strokeOptsCoord(ctx, rec)} (${fmtTikZNumber(p.x)},${fmtTikZNumber(p.y)}) -- (${fmtTikZNumber(end.x)},${fmtTikZNumber(end.y)});`,
      );
      break;
    }
    case 'circle': {
      if (!isVisible(rec)) break;
      const c = centerOfCircleCoord(ctx, rec);
      const r = radiusOfCircleCoord(ctx, rec);
      ctx.drawLines.push(
        `\\draw${strokeOptsCoord(ctx, rec)} (${fmtTikZNumber(c.x)},${fmtTikZNumber(c.y)}) circle[radius=${fmtTikZNumber(r)}];`,
      );
      break;
    }
    case 'arc':
      emitArcCoord(ctx, rec);
      break;
    case 'polygon': {
      if (!isVisible(rec)) break;
      const names = rec.parentIds.map((id) => pointName(ctx, id));
      ctx.drawLines.push(
        `\\draw${fillOptsCoord(ctx, rec)} ${names.map((n) => `(${n})`).join(' -- ')} -- cycle;`,
      );
      break;
    }
    case 'angle':
      emitAngleMarkCoord(ctx, rec);
      break;
    case 'text':
    case 'measurement':
      emitTextOrMeasurementCoord(ctx, rec);
      break;
    case 'tickmark':
      emitTickCoord(ctx, rec);
      break;
    case 'tangent':
      emitTangentCoord(ctx, rec);
      break;
    case 'perpendicular':
    case 'parallel':
    case 'perpbisector':
    case 'bisector': {
      if (!isVisible(rec)) break;
      const p = anchorPointOfLine(ctx, rec);
      infiniteLineDraw(ctx, strokeOptsCoord(ctx, rec), p, lineDirection(ctx, rec));
      break;
    }
  }
};

/** Chốt hình: chấm điểm + nhãn heuristic (pure TikZ). */
export const finishCoordinate = (ctx: Ctx): void => {
  if (ctx.pointDots.length === 0) return;
  const cx = ctx.pointDots.reduce((acc, d) => acc + d.x, 0) / ctx.pointDots.length;
  const cy = ctx.pointDots.reduce((acc, d) => acc + d.y, 0) / ctx.pointDots.length;
  for (const d of ctx.pointDots) {
    ctx.drawLines.push(`\\fill (${d.name}) circle (1.6pt);`);
  }
  if (!ctx.opts.labels) return;
  for (const d of ctx.pointDots) {
    const word = labelPosWord(d.x - cx, d.y - cy);
    const ux = d.x - cx;
    const uy = d.y - cy;
    const l = Math.hypot(ux, uy) || 1;
    const off = 0.28;
    ctx.drawLines.push(
      `\\node[${word}] at (${fmtTikZNumber(d.x + (ux / l) * off)},${fmtTikZNumber(d.y + (uy / l) * off)}) {$${d.name}$};`,
    );
  }
};

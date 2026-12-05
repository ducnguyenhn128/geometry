import type { CreationRecord } from '../engine/types';
import { arcRangeOf, circumcircleOf, type Vec2 } from '../geometry/math';
import { formatNumber } from '../utils/math';
import { fmtTikZNumber, labelPosWord } from './format';
import { escapeLatexText, latexMathSymbols } from './names';
import {
  blockComment,
  isVisible,
  mustRec,
  pointName,
  type Ctx,
} from './context';
import { emitPointDef } from './context';
import { TikZExportError } from './types';
import { circleReprOf, collectDot, fillOpts, linePairOf, normAngle, strokeOpts } from './macro-repr';

/** Giao điểm: altitude-foot → projection; LL → InterLL; LC → InterLC theo index; còn lại fallback tọa độ. */
const emitIntersection = (ctx: Ctx, rec: CreationRecord): void => {
  if (!rec.name) return;
  const name = rec.name;

  if (rec.params.role === 'altitude-foot') {
    const v = pointName(ctx, rec.parentIds[0]);
    const [s1, s2] = linePairOf(ctx, rec.parentIds[1]);
    ctx.defLines.push(
      `\\tkzDefPointBy[projection=onto ${s1}--${s2}](${v})`,
      `\\tkzGetPoint{${name}}`,
    );
    collectDot(ctx, rec, ctx.resolve(rec.uid));
    return;
  }

  const [uidA, uidB] = rec.parentIds;
  const recA = mustRec(ctx, uidA);
  const recB = mustRec(ctx, uidB);
  const LINEAR = new Set(['segment', 'line', 'ray', 'perpendicular', 'perpbisector', 'parallel', 'bisector', 'tangent']);
  const CIRCLE = new Set(['circle', 'circumcircle']);
  const aLinear = LINEAR.has(recA.elType);
  const bLinear = LINEAR.has(recB.elType);
  const aCircle = CIRCLE.has(recA.jxgType);
  const bCircle = CIRCLE.has(recB.jxgType);

  // Tiếp tuyến × chính đường tròn của nó = TIẾP ĐIỂM: dùng lại điểm tkz đã dựng
  // (\tkzInterLC với nghiệm kép dễ vỡ trong TeX).
  const tangentRec =
    recA.elType === 'tangent' && recA.parentIds[0] === uidB
      ? recA
      : recB.elType === 'tangent' && recB.parentIds[0] === uidA
        ? recB
        : undefined;
  if (tangentRec) {
    const [p, h] = linePairOf(ctx, tangentRec.uid);
    const contact = tangentRec.jxgType === 'tangentto' ? h : p;
    ctx.defLines.push(`\\coordinate (${name}) at (${contact});`);
    collectDot(ctx, rec, ctx.resolve(rec.uid));
    return;
  }

  if (aLinear && bLinear) {
    const [a1, a2] = linePairOf(ctx, uidA);
    const [b1, b2] = linePairOf(ctx, uidB);
    ctx.defLines.push(`\\tkzInterLL(${a1},${a2})(${b1},${b2})`, `\\tkzGetPoint{${name}}`);
  } else if ((aCircle && bLinear) || (bCircle && aLinear)) {
    const lineUid = aLinear ? uidA : uidB;
    const circleRec = aCircle ? recA : recB;
    const [l1, l2] = linePairOf(ctx, lineUid);
    const { center, bound } = circleReprOf(ctx, circleRec);
    const idx = Number(rec.params.index ?? 0);
    const getter = idx === 1 ? '\\tkzGetSecondPoint' : '\\tkzGetFirstPoint';
    ctx.defLines.push(
      `\\tkzInterLC(${l1},${l2})(${center},${bound})`,
      `${getter}{${name}}`,
    );
  } else {
    // Giao hai đường tròn (hoặc tổ hợp lạ) — chưa có macro trực tiếp, dùng tọa độ.
    ctx.defLines.push(`%     giao phức tạp — dùng tọa độ`);
    emitPointDef(ctx, name, ctx.resolve(rec.uid));
  }
  collectDot(ctx, rec, ctx.resolve(rec.uid));
};

/** Cung qua 3 điểm: helper tâm ngoại tiếp + form towards (center,start)(end) đi qua điểm giữa. */
const emitArc = (ctx: Ctx, rec: CreationRecord): void => {
  if (!isVisible(rec)) return;
  const ids = rec.parentIds;
  const sName = pointName(ctx, ids[0]);
  const eName = pointName(ctx, ids[2]);
  const s = ctx.resolve(ids[0]);
  const m = ctx.resolve(ids[1]);
  const e = ctx.resolve(ids[2]);
  const cc = circumcircleOf(s, m, e);
  if (!cc) throw new TikZExportError('Cung qua 3 điểm thẳng hàng — không xác định được tâm');
  const h = ctx.helpers.take();
  emitPointDef(ctx, h, cc.c);
  const { start } = arcRangeOf(cc.c, s, m, e);
  const aS = Math.atan2(s.y - cc.c.y, s.x - cc.c.x);
  const firstIsS = Math.abs(normAngle(start - aS)) < 1e-6 || Math.abs(normAngle(start - aS) - Math.PI * 2) < 1e-6;
  const first = firstIsS ? sName : eName;
  const second = firstIsS ? eName : sName;
  ctx.drawLines.push(`\\tkzDrawArc(${h},${first})(${second})`);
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

/** text thường → \node; measurement length/angle → \tkzLabelSegment/\tkzLabelAngle. */
const emitTextOrMeasurement = (ctx: Ctx, rec: CreationRecord): void => {
  const kind = rec.params.kind as string | undefined;
  if (kind === 'length') {
    if (!ctx.opts.measurements || !isVisible(rec)) return;
    const seg = mustRec(ctx, rec.parentIds[0]);
    const [p, q] = linePairOf(ctx, seg.uid);
    const p1 = ctx.resolve(seg.parentIds[0]);
    const p2 = ctx.resolve(seg.parentIds[1]);
    const value = formatNumber(Math.hypot(p1.x - p2.x, p1.y - p2.y), 2);
    ctx.drawLines.push(`\\tkzLabelSegment[pos=.5,below](${p},${q}){$${value}$}`);
    return;
  }
  if (kind === 'angle') {
    if (!ctx.opts.measurements || !isVisible(rec)) return;
    const armUids = rec.params.armUids as string[] | undefined;
    if (!armUids || armUids.length !== 3) return;
    const [s, v, e] = armUids.map((id) => pointName(ctx, id));
    const deg = angleValueDeg(ctx.resolve(armUids[0]), ctx.resolve(armUids[1]), ctx.resolve(armUids[2]));
    ctx.drawLines.push(
      `\\tkzLabelAngle[pos=.7](${s},${v},${e}){$${formatNumber(deg, 1)}^{\\circ}$}`,
    );
    return;
  }
  // Văn bản tự do — vị trí nằm trong params.x/y (move luôn đồng bộ params)
  if (!isVisible(rec)) return;
  const s = ctx.opts.scale > 0 ? ctx.opts.scale : 1;
  const x = Number(rec.params.x ?? 0) * s;
  const y = Number(rec.params.y ?? 0) * s;
  const content = latexMathSymbols(escapeLatexText(String(rec.params.content ?? '')));
  ctx.drawLines.push(`\\node[anchor=west] at (${fmtTikZNumber(x)},${fmtTikZNumber(y)}) {${content}};`);
};

/** Phát mã macro cho MỘT record (records đã đảm bảo cha đứng trước con). */
export const emitMacroRecord = (ctx: Ctx, rec: CreationRecord): void => {
  // GĐ12: nét vẽ tự do không có intent tkz-euclide tương ứng → bỏ qua hoàn toàn.
  if (rec.elType === 'stroke') return;
  blockComment(ctx, rec);
  switch (rec.elType) {
    case 'point':
    case 'glider': {
      if (!rec.name) break;
      const p = ctx.resolve(rec.uid);
      emitPointDef(ctx, rec.name, p);
      collectDot(ctx, rec, p);
      break;
    }
    case 'midpoint': {
      if (!rec.name) break;
      const [a, b] = rec.parentIds.map((id) => pointName(ctx, id));
      ctx.defLines.push(`\\tkzDefMidPoint(${a},${b})`, `\\tkzGetPoint{${rec.name}}`);
      collectDot(ctx, rec, ctx.resolve(rec.uid));
      break;
    }
    case 'intersection':
      emitIntersection(ctx, rec);
      break;
    case 'segment':
    case 'line':
    case 'ray': {
      const [p, q] = linePairOf(ctx, rec.uid);
      if (!isVisible(rec)) break;
      const opts = strokeOpts(ctx, rec);
      if (rec.elType === 'segment') {
        ctx.drawLines.push(`\\tkzDrawSegment${opts}(${p},${q})`);
      } else if (rec.elType === 'line') {
        ctx.drawLines.push(`\\tkzDrawLine${opts}(${p},${q})`);
      } else {
        ctx.drawLines.push(`\\tkzDrawLine${opts ? `${opts},` : '['}add=0 and 1](${p},${q})`);
      }
      break;
    }
    case 'circle': {
      const { center, bound } = circleReprOf(ctx, rec);
      if (!isVisible(rec)) break;
      ctx.drawLines.push(`\\tkzDrawCircle${strokeOpts(ctx, rec)}(${center},${bound})`);
      break;
    }
    case 'arc':
      emitArc(ctx, rec);
      break;
    case 'polygon': {
      if (!isVisible(rec)) break;
      const names = rec.parentIds.map((id) => pointName(ctx, id));
      ctx.drawLines.push(`\\tkzDrawPolygon${fillOpts(ctx, rec)}(${names.join(',')})`);
      break;
    }
    case 'angle': {
      if (!isVisible(rec)) break;
      const [s, v, e] = rec.parentIds.map((id) => pointName(ctx, id));
      // GĐ8: dấu vuông — theo params.role hoặc góc thực ≈90° (khớp canvas JSXGraph).
      const deg = angleValueDeg(
        ctx.resolve(rec.parentIds[0]),
        ctx.resolve(rec.parentIds[1]),
        ctx.resolve(rec.parentIds[2]),
      );
      if (rec.params.role === 'right-angle' || Math.abs(deg - 90) < 1) {
        ctx.drawLines.push(`\\tkzMarkRightAngle[size=.5](${s},${v},${e})`);
        break;
      }
      const fill = fillOpts(ctx, rec).replace('[', '').replace(']', '');
      const extra = fill ? `,${fill}` : '';
      ctx.drawLines.push(`\\tkzMarkAngle[size=.5${extra}](${s},${v},${e})`);
      break;
    }
    case 'text':
    case 'measurement':
      emitTextOrMeasurement(ctx, rec);
      break;
    case 'tickmark': {
      if (!ctx.opts.measurements || !isVisible(rec)) break;
      const count = Math.max(1, Math.min(3, Number(rec.params.count ?? 1)));
      const mark = '|'.repeat(count);
      const [p, q] = linePairOf(ctx, rec.parentIds[0]);
      ctx.drawLines.push(`\\tkzMarkSegments[mark=${mark},size=.3](${p},${q})`);
      break;
    }
    case 'perpendicular':
    case 'parallel':
    case 'perpbisector':
    case 'bisector':
    case 'tangent': {
      const [p, q] = linePairOf(ctx, rec.uid);
      if (!isVisible(rec)) break;
      const add = rec.elType === 'bisector' ? '[add=0 and 2]' : '';
      ctx.drawLines.push(`\\tkzDrawLine${strokeOpts(ctx, rec)}${add}(${p},${q})`);
      break;
    }
  }
};

/** Chốt hình: \tkzDrawPoints cho các điểm visible + nhãn heuristic 8 hướng. */
export const finishMacro = (ctx: Ctx): void => {
  if (ctx.pointDots.length === 0) return;
  ctx.drawLines.push(`\\tkzDrawPoints(${ctx.pointDots.map((d) => d.name).join(',')})`);
  if (!ctx.opts.labels) return;
  const cx = ctx.pointDots.reduce((acc, d) => acc + d.x, 0) / ctx.pointDots.length;
  const cy = ctx.pointDots.reduce((acc, d) => acc + d.y, 0) / ctx.pointDots.length;
  for (const d of ctx.pointDots) {
    const word = labelPosWord(d.x - cx, d.y - cy);
    ctx.drawLines.push(`\\tkzLabelPoint[${word}](${d.name}){$${d.name}$}`);
  }
};

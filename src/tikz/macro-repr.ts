import type { CreationRecord } from '../engine/types';
import type { Vec2 } from '../geometry/math';
import { fmtTikZNumber } from './format';
import { escapeLatexText } from './names';
import { isVisible, mustRec, pointName, styleColorName, styleOf, type Ctx } from './context';
import { TikZExportError } from './types';

export const normAngle = (a: number): number => {
  const T = Math.PI * 2;
  return ((a % T) + T) % T;
};

export const dist = (p: Vec2, q: Vec2): number => Math.hypot(p.x - q.x, p.y - q.y);

/** Nhãn điểm trong math mode; tên lạ bọc \text{} + escape. */
export const labelTex = (name: string): string =>
  /^[A-Za-z0-9]+$/.test(name) ? `$${name}$` : `$\\text{${escapeLatexText(name)}}$`;

/** (tâm, điểm biên) của đường tròn — circumcircle phát \tkzDefCircle[circum]. */
export const circleReprOf = (
  ctx: Ctx,
  rec: CreationRecord,
): { center: string; bound: string } => {
  const cached = ctx.circleRepr.get(rec.uid);
  if (cached) return cached;
  let repr: { center: string; bound: string };
  if (rec.jxgType === 'circumcircle') {
    const [p1, p2, p3] = rec.parentIds.map((id) => pointName(ctx, id));
    const c = ctx.helpers.take();
    const b = ctx.helpers.take();
    ctx.defLines.push(
      `\\tkzDefCircle[circum](${p1},${p2},${p3})`,
      `\\tkzGetFirstPoint{${c}}`,
      `\\tkzGetSecondPoint{${b}}`,
    );
    repr = { center: c, bound: b };
  } else {
    repr = {
      center: pointName(ctx, rec.parentIds[0]),
      bound: pointName(ctx, rec.parentIds[1]),
    };
  }
  ctx.circleRepr.set(rec.uid, repr);
  return repr;
};

/** Cặp tên điểm biểu diễn "đường" — phát helper def cho đường dựng khi cần. */
export const linePairOf = (ctx: Ctx, uid: string): [string, string] => {
  const cached = ctx.lineRepr.get(uid);
  if (cached) return cached;
  const rec = mustRec(ctx, uid);
  let pair: [string, string];
  switch (rec.elType) {
    case 'segment':
    case 'line':
    case 'ray': {
      pair = [pointName(ctx, rec.parentIds[0]), pointName(ctx, rec.parentIds[1])];
      break;
    }
    case 'perpendicular':
    case 'parallel': {
      const [lUid, pUid] = rec.parentIds;
      const [a, b] = linePairOf(ctx, lUid);
      const p = pointName(ctx, pUid);
      const w = ctx.helpers.take();
      const key = rec.elType === 'perpendicular' ? 'orthogonal' : 'parallel';
      ctx.defLines.push(
        `\\tkzDefLine[${key}=through ${p}](${a},${b})`,
        `\\tkzGetPoint{${w}}`,
      );
      pair = [p, w];
      break;
    }
    case 'perpbisector': {
      const [a, b] = rec.parentIds.map((id) => pointName(ctx, id));
      const m = pointName(ctx, String(rec.params.midpointUid));
      const w = ctx.helpers.take();
      ctx.defLines.push(
        `\\tkzDefLine[orthogonal=through ${m}](${a},${b})`,
        `\\tkzGetPoint{${w}}`,
      );
      pair = [m, w];
      break;
    }
    case 'bisector': {
      const [s, v, e] = rec.parentIds.map((id) => pointName(ctx, id));
      const z = ctx.helpers.take();
      ctx.defLines.push(
        `\\tkzDefLine[bisector](${s},${v},${e})`,
        `\\tkzGetPoint{${z}}`,
      );
      pair = [v, z];
      break;
    }
    case 'tangent': {
      if (rec.jxgType === 'tangentto') {
        // Điểm NGOÀI vòng → 2 tiếp điểm, chọn theo params.index.
        const circleRec = mustRec(ctx, rec.parentIds[0]);
        const { center, bound } = circleReprOf(ctx, circleRec);
        const e = pointName(ctx, rec.parentIds[1]);
        // 2 tiếp tuyến cùng (đường tròn, điểm) dùng chung MỘT lần dựng tiếp điểm.
        const sharedKey = `tangent-from:${rec.parentIds[0]}:${rec.parentIds[1]}`;
        let contacts = ctx.lineRepr.get(sharedKey);
        if (!contacts) {
          contacts = [ctx.helpers.take(), ctx.helpers.take()];
          ctx.defLines.push(
            `\\tkzDefLine[tangent from=${e}](${center},${bound})`,
            `\\tkzGetPoints{${contacts[0]}}{${contacts[1]}}`,
          );
          ctx.lineRepr.set(sharedKey, contacts);
        }
        const [h1, h2] = contacts;
        const idx = Number(rec.params.index ?? 0);
        // Đối chiếu tkz-euclide 5.13c: điểm THỨ HAI của tangent from = index 0
        // của JSXGraph (xem tangentContactForIndex ở coordinate.ts).
        pair = [e, idx === 1 ? h1 : h2];
      } else {
        // Điểm TRÊN vòng → tiếp tuyến tại điểm.
        const circleRec = mustRec(ctx, rec.parentIds[0]);
        const { center } = circleReprOf(ctx, circleRec);
        const p = pointName(ctx, rec.parentIds[1]);
        const t = ctx.helpers.take();
        ctx.defLines.push(
          `\\tkzDefLine[tangent at=${p}](${center})`,
          `\\tkzGetPoint{${t}}`,
        );
        pair = [p, t];
      }
      break;
    }
    default:
      throw new TikZExportError(
        `Không biểu diễn được ${rec.elType} thành cặp điểm cho giao điểm`,
      );
  }
  ctx.lineRepr.set(uid, pair);
  return pair;
};

/** Tùy chọn nét từ params.style (màu ngoài theme, đứt, đậm). */
export const strokeOpts = (ctx: Ctx, rec: CreationRecord): string => {
  const st = styleOf(rec);
  const parts: string[] = [];
  const color = styleColorName(ctx, st.strokeColor);
  if (color) parts.push(`color=${color}`);
  if (st.dash !== undefined && st.dash !== 0) parts.push('dashed');
  if (typeof st.strokeWidth === 'number' && st.strokeWidth >= 3) parts.push('thick');
  return parts.length > 0 ? `[${parts.join(',')}]` : '';
};

/** Tùy chọn fill từ style (polygon/angle) — không có style thì bỏ trống. */
export const fillOpts = (ctx: Ctx, rec: CreationRecord): string => {
  const st = styleOf(rec);
  const color = styleColorName(ctx, st.fillColor, { allowTheme: true });
  const opacity = typeof st.fillOpacity === 'number' ? st.fillOpacity : undefined;
  if (!color && opacity === undefined) return '';
  const parts: string[] = [];
  if (color) parts.push(`fill=${color}`);
  if (opacity !== undefined) parts.push(`fill opacity=${fmtTikZNumber(opacity)}`);
  return `[${parts.join(',')}]`;
};

/** Gom điểm visible có tên để chốt hình bằng \tkzDrawPoints + nhãn. */
export const collectDot = (ctx: Ctx, rec: CreationRecord, p: Vec2): void => {
  if (!rec.name || !isVisible(rec)) return;
  ctx.pointDots.push({ name: rec.name, x: p.x, y: p.y });
};

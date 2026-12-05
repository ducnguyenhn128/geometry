import type JXG from 'jsxgraph';
import { distPointToSegment, intersectPrimitives } from '../../geometry/math';
import type { Vec2 } from '../../geometry/math';
import { elementToPrimitive } from '../element-primitive';
import type { ToolHost } from '../base-tool';
import type { PickTarget } from '../picker';

/** Đường có 2 điểm định nghĩa thật (dùng được cho trung điểm/trung trực). */
const POINT_PAIR_LINE_TYPES = ['segment', 'line', 'ray'];
/** Mọi đường thẳng (kể cả đường dựng) — dùng được làm đường gốc cho vuông góc/song song/đường cao. */
const STRAIGHT_LINE_TYPES = [
  ...POINT_PAIR_LINE_TYPES,
  'perpendicular',
  'parallel',
  'bisector',
  'tangent',
  'tangentto',
];

/** Trả về đối tượng dạng đường (đoạn/đường thẳng/tia) nếu target đang trỏ vào một cái, ngược lại undefined. */
export const lineLikeOf = (target: PickTarget): JXG.Line | undefined => {
  const obj = target.object;
  if (obj && POINT_PAIR_LINE_TYPES.includes(obj.elType ?? '')) return obj as JXG.Line;
  return undefined;
};

/**
 * Đường được chọn: một đường thẳng có sẵn, hoặc MỘT CẠNH của đa giác (chưa là
 * đối tượng riêng — chỉ tạo đoạn thẳng thật khi phép dựng thực sự cần, xem materializeLine).
 */
export type LinePick = { line: JXG.Line } | { side: [JXG.Point, JXG.Point] };

/** Cạnh đa giác gần `pos` nhất → 2 đỉnh của nó. */
const polygonSideAt = (poly: JXG.Polygon, pos: Vec2): [JXG.Point, JXG.Point] | undefined => {
  const borders = (poly as unknown as { borders: JXG.Line[] }).borders ?? [];
  let best: { side: [JXG.Point, JXG.Point]; d: number } | undefined;
  for (const b of borders) {
    const d = distPointToSegment(
      pos,
      { x: b.point1.X(), y: b.point1.Y() },
      { x: b.point2.X(), y: b.point2.Y() },
    );
    if (!best || d < best.d) best = { side: [b.point1, b.point2], d };
  }
  return best?.side;
};

/**
 * Chọn đường cho phép dựng. `anyStraight`: nhận cả đường dựng (vuông góc, song song,
 * tiếp tuyến…); false: chỉ đường có 2 điểm định nghĩa thật (trung điểm/trung trực).
 * Cạnh đa giác luôn được nhận.
 */
export const linePickOf = (target: PickTarget, anyStraight: boolean): LinePick | undefined => {
  const obj = target.object;
  if (!obj) return undefined;
  const types = anyStraight ? STRAIGHT_LINE_TYPES : POINT_PAIR_LINE_TYPES;
  if (types.includes(obj.elType ?? '')) return { line: obj as JXG.Line };
  if (obj.elType === 'polygon') {
    const side = polygonSideAt(obj as JXG.Polygon, target.pos);
    if (side) return { side };
  }
  return undefined;
};

/** 2 điểm xác định hướng của đường đã chọn (preview / kiểm tra thẳng hàng). */
export const pickEndpoints = (pick: LinePick): [JXG.Point, JXG.Point] =>
  'line' in pick ? [pick.line.point1, pick.line.point2] : pick.side;

/**
 * Cạnh đa giác → đoạn thẳng thật (dùng lại đoạn đã có cùng 2 đầu mút nếu có),
 * để phép dựng có cha là đối tượng được quản lý (lưu/undo/xuất TikZ đúng).
 */
export const segmentForSide = (host: ToolHost, a: JXG.Point, b: JXG.Point): JXG.Line => {
  const ua = host.factory.findManaged(a)?.uid;
  const ub = host.factory.findManaged(b)?.uid;
  const existing = host.factory.getAllManaged().find((m) => {
    if (m.record.elType !== 'segment' || m.record.parentIds.length !== 2) return false;
    const [p, q] = m.record.parentIds;
    return (p === ua && q === ub) || (p === ub && q === ua);
  });
  if (existing) return existing.element as JXG.Line;
  return host.factory.createSegment(a, b);
};

export const materializeLine = (host: ToolHost, pick: LinePick): JXG.Line =>
  'line' in pick ? pick.line : segmentForSide(host, ...pick.side);

/** Nếu element là đa giác → đoạn thẳng của cạnh gần `pos` nhất; ngược lại giữ nguyên. */
export const sideIfPolygon = (
  host: ToolHost,
  el: JXG.GeometryElement,
  pos: Vec2,
): JXG.GeometryElement => {
  if (el.elType !== 'polygon') return el;
  const side = polygonSideAt(el as JXG.Polygon, pos);
  return side ? segmentForSide(host, ...side) : el;
};

export const circleOf = (target: PickTarget): JXG.Circle | undefined => {
  const obj = target.object;
  if (obj && obj.elType === 'circle') return obj as JXG.Circle;
  return undefined;
};

const primitiveOf = (host: ToolHost, el: JXG.GeometryElement) =>
  elementToPrimitive(
    el,
    (id) => host.factory.getAllManaged().find((m) => m.uid === id),
    (id) => host.factory.getElementById(id),
  );

/** true nếu 2 đối tượng thực sự cắt nhau (tính bằng hình học thuần, không phụ thuộc JSXGraph). */
export const hasRealIntersection = (
  host: ToolHost,
  a: JXG.GeometryElement,
  b: JXG.GeometryElement,
): boolean => {
  const pa = primitiveOf(host, a);
  const pb = primitiveOf(host, b);
  if (!pa || !pb) return false;
  return intersectPrimitives(pa, pb).length > 0;
};

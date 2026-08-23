import type JXG from 'jsxgraph';
import { circumcircleOf } from '../geometry/math';
import type { Primitive, Vec2 } from '../geometry/math';
import type { ManagedElement } from '../engine/types';

const usrPos = (p: JXG.Point): Vec2 => {
  const c = p.coords.usrCoords;
  return { x: c[1], y: c[2] };
};

export const pointPosition = usrPos;

/**
 * Đọc vị trí hiện tại của một phần tử và trả về primitive thuần để tính toán
 * (khoảng cách, giao điểm). Với cung tròn phụ thuộc record parentIds của factory.
 */
export const elementToPrimitive = (
  el: JXG.GeometryElement,
  findManaged: (id: string) => ManagedElement | undefined,
  getElement: (id: string) => JXG.GeometryElement | undefined,
): Primitive | null => {
  const elType = el.elType;

  if (elType === 'segment') {
    const line = el as JXG.Line;
    return { kind: 'segment', a: usrPos(line.point1), b: usrPos(line.point2) };
  }
  if (
    elType === 'line' ||
    elType === 'perpendicular' ||
    elType === 'parallel' ||
    elType === 'bisector' ||
    elType === 'tangent' ||
    elType === 'tangentto'
  ) {
    const line = el as JXG.Line;
    return { kind: 'line', a: usrPos(line.point1), b: usrPos(line.point2) };
  }
  if (elType === 'ray') {
    const line = el as JXG.Line;
    return { kind: 'ray', origin: usrPos(line.point1), through: usrPos(line.point2) };
  }

  if (elType === 'circle') {
    const circle = el as JXG.Circle;
    return { kind: 'circle', c: usrPos(circle.center), r: circle.Radius() };
  }

  if (elType === 'arc' || elType === 'circumcirclearc') {
    const managed = findManaged(el.id);
    if (!managed) return null;
    const ids = managed.record.parentIds;
    if (ids.length !== 3) return null;
    const pts = ids.map((id) => getElement(id)).filter(Boolean) as JXG.Point[];
    if (pts.length !== 3) return null;
    const [start, through, end] = pts.map(usrPos);
    const cc = circumcircleOf(start, through, end);
    if (!cc) return null;
    return { kind: 'arc', c: cc.c, r: cc.r, from: start, through, to: end };
  }

  return null;
};

export const isCurveElement = (el: JXG.GeometryElement): boolean =>
  [
    'segment',
    'line',
    'ray',
    'circle',
    'arc',
    'circumcirclearc',
    'polygon',
    'perpendicular',
    'parallel',
    'bisector',
    'tangent',
    'tangentto',
  ].includes(el.elType ?? '');

export const isPointElement = (el: JXG.GeometryElement): boolean =>
  ['point', 'glider', 'intersection', 'midpoint'].includes(el.elType ?? '');

export const polygonBorderSegments = (
  poly: JXG.Polygon,
): { kind: 'segment'; a: Vec2; b: Vec2 }[] => {
  const borders = (poly as unknown as { borders: JXG.Line[] }).borders ?? [];
  return borders
    .filter((b) => b.visProp.visible !== false)
    .map((b) => ({ kind: 'segment' as const, a: usrPos(b.point1), b: usrPos(b.point2) }));
};

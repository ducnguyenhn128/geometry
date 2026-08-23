import type JXG from 'jsxgraph';
import { distPointToLine, intersectPrimitives } from '../../geometry/math';
import type { Vec2 } from '../../geometry/math';
import { elementToPrimitive } from '../element-primitive';
import type { ToolHost } from '../base-tool';
import type { PickTarget } from '../picker';

const LINE_LIKE_TYPES = ['segment', 'line', 'ray'];

/** Trả về đối tượng dạng đường (đoạn/đường thẳng/tia) nếu target đang trỏ vào một cái, ngược lại undefined. */
export const lineLikeOf = (target: PickTarget): JXG.Line | undefined => {
  const obj = target.object;
  if (obj && LINE_LIKE_TYPES.includes(obj.elType ?? '')) return obj as JXG.Line;
  return undefined;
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

/** true nếu điểm nằm trên đường (dung sai nhỏ) — dùng để chặn song song trùng hướng. */
export const pointOnLine = (host: ToolHost, line: JXG.Line, point: Vec2): boolean => {
  const prim = primitiveOf(host, line);
  if (!prim || prim.kind !== 'line') return false;
  return distPointToLine(point, prim.a, prim.b) < 1e-3;
};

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

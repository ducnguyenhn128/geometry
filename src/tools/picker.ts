import type JXG from 'jsxgraph';
import type { GeoBoard } from '../engine/board';
import type { GeometryFactory } from '../engine/factory';
import { distPointToPrimitive, intersectPrimitives } from '../geometry/math';
import type { Primitive, Vec2 } from '../geometry/math';
import { elementToPrimitive, pointPosition, polygonBorderSegments } from './element-primitive';

export interface IntersectionHit {
  a: JXG.GeometryElement;
  b: JXG.GeometryElement;
  pos: Vec2;
}

export interface PickTarget {
  pos: Vec2;
  /** Điểm có sẵn gần con trỏ nhất */
  point?: JXG.Point;
  /** Giao điểm tiềm năng của 2 đối tượng (chưa được tạo) */
  intersection?: IntersectionHit;
  /** Đường/đa giác để gắn điểm mới lên (glider) hoặc chọn */
  object?: JXG.GeometryElement;
}

const POINT_EL_TYPES = ['point', 'glider', 'intersection', 'midpoint'];
const CURVE_EL_TYPES = [
  'segment',
  'line',
  'ray',
  'circle',
  'arc',
  'circumcirclearc',
  'perpendicular',
  'parallel',
  'bisector',
  'tangent',
  'tangentto',
];

/**
 * Smart-pick kiểu GeoGebra: ưu tiên điểm có sẵn → giao điểm tiềm năng →
 * đối tượng (để tạo điểm trên đối tượng).
 */
export class SmartPicker {
  constructor(
    private readonly board: GeoBoard,
    private readonly factory: GeometryFactory,
  ) {}

  pick(pos: Vec2, tolPx = 12): PickTarget {
    const tol = this.board.worldTolerance(tolPx);
    const target: PickTarget = { pos };

    const point = this.nearestPoint(pos, tol);
    if (point) {
      target.point = point.el;
      return target;
    }

    const hit = this.nearestIntersection(pos, tol) ?? this.nearestCurve(pos, tol);
    if (hit?.kind === 'intersection') {
      target.intersection = hit.value;
    } else if (hit?.kind === 'object') {
      target.object = hit.value;
    }
    return target;
  }

  private managedElements(): import('../engine/types').ManagedElement[] {
    return this.factory.getAllManaged().filter((m) => !this.factory.isGhost(m.element));
  }

  private visible(el: JXG.GeometryElement): boolean {
    return el.visProp.visible !== false && el.getAttribute('visible') !== false;
  }

  private nearestPoint(
    pos: Vec2,
    tol: number,
  ): { el: JXG.Point; dist: number } | undefined {
    let best: { el: JXG.Point; dist: number } | undefined;
    for (const m of this.managedElements()) {
      const el = m.element as unknown;
      if (!POINT_EL_TYPES.includes((el as JXG.GeometryElement).elType ?? '')) continue;
      const p = el as JXG.Point;
      if (!this.visible(p)) continue;
      const d = Math.hypot(pointPosition(p).x - pos.x, pointPosition(p).y - pos.y);
      if (d <= tol && (!best || d < best.dist)) best = { el: p, dist: d };
    }
    return best;
  }

  private curvePrimitives(): Map<string, Primitive[]> {
    const map = new Map<string, Primitive[]>();
    for (const m of this.managedElements()) {
      const el = m.element;
      if (!this.visible(el)) continue;
      if (CURVE_EL_TYPES.includes(el.elType ?? '')) {
        const prim = elementToPrimitive(
          el,
          (id) => this.managedMap.get(id),
          (id) => this.jxgObjects.get(id),
        );
        if (prim) map.set(el.id, [prim]);
      } else if (el.elType === 'polygon') {
        map.set(el.id, polygonBorderSegments(el as JXG.Polygon));
      }
    }
    return map;
  }

  private managedMap = new Map<string, import('../engine/types').ManagedElement>();
  private jxgObjects = new Map<string, JXG.GeometryElement>();

  private nearestIntersection(
    pos: Vec2,
    tol: number,
  ): { kind: 'intersection'; value: IntersectionHit; dist: number } | undefined {
    this.refreshLookupMaps();
    const prims = this.curvePrimitives();
    let best:
      | { kind: 'intersection'; value: IntersectionHit; dist: number }
      | undefined;

    const ids = [...prims.keys()];
    for (let i = 0; i < ids.length; i++) {
      for (let j = i + 1; j < ids.length; j++) {
        const a = this.jxgObjects.get(ids[i]);
        const b = this.jxgObjects.get(ids[j]);
        if (!a || !b || this.shareParents(a, b)) continue;
        for (const pa of prims.get(ids[i])!) {
          for (const pb of prims.get(ids[j])!) {
            for (const pt of intersectPrimitives(pa, pb)) {
              const d = Math.hypot(pt.x - pos.x, pt.y - pos.y);
              if (d <= tol && (!best || d < best.dist)) {
                best = { kind: 'intersection', value: { a, b, pos: pt }, dist: d };
              }
            }
          }
        }
      }
    }
    return best;
  }

  private nearestCurve(
    pos: Vec2,
    tol: number,
  ): { kind: 'object'; value: JXG.GeometryElement; dist: number } | undefined {
    this.refreshLookupMaps();
    const prims = this.curvePrimitives();
    let best: { kind: 'object'; value: JXG.GeometryElement; dist: number } | undefined;
    for (const [id, list] of prims) {
      const el = this.jxgObjects.get(id);
      if (!el) continue;
      let minDist = Infinity;
      for (const prim of list) {
        minDist = Math.min(minDist, distPointToPrimitive(pos, prim));
      }
      if (minDist <= tol && (!best || minDist < best.dist)) {
        best = { kind: 'object', value: el, dist: minDist };
      }
    }
    return best;
  }

  private refreshLookupMaps(): void {
    this.managedMap.clear();
    this.jxgObjects.clear();
    for (const m of this.factory.getAllManaged()) {
      this.managedMap.set(m.uid, m);
      this.jxgObjects.set(m.element.id, m.element);
    }
  }

  private shareParents(a: JXG.GeometryElement, b: JXG.GeometryElement): boolean {
    const parentsOf = (el: JXG.GeometryElement): string[] => {
      const m = this.managedMap.get(el.id);
      return m ? m.record.parentIds : [];
    };
    const pa = new Set(parentsOf(a));
    return parentsOf(b).some((id) => pa.has(id));
  }
}

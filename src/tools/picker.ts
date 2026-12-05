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

/**
 * Đối tượng để CHỌN tại target: điểm → đối tượng → (gần chỗ 2 đường cắt nhau mà
 * chưa có điểm) đường gần con trỏ hơn trong 2 đường đó. Trước đây vùng ~12px quanh
 * mọi giao điểm "chết" với tool Chọn/menu chuột phải vì pick chỉ trả intersection.
 */
export const selectableOf = (target: PickTarget): JXG.GeometryElement | undefined => {
  if (target.point) return target.point;
  if (target.object) return target.object;
  const hit = target.intersection;
  if (!hit) return undefined;
  return distanceTo(target.pos, hit.b) < distanceTo(target.pos, hit.a) ? hit.b : hit.a;
};

/** Khoảng cách con trỏ → đường (cung tròn không tra được primitive ở đây → coi như xa). */
const distanceTo = (pos: Vec2, el: JXG.GeometryElement): number => {
  if (el.elType === 'polygon') {
    const sides = polygonBorderSegments(el as JXG.Polygon);
    return Math.min(Infinity, ...sides.map((p) => distPointToPrimitive(pos, p)));
  }
  const prim = elementToPrimitive(el, () => undefined, () => undefined);
  return prim ? distPointToPrimitive(pos, prim) : Infinity;
};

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
 *
 * Perf GĐ5: trong phạm vi MỘT lần pick, lookup maps + bảng primitives được
 * dựng đúng MỘT lượt (dùng chung giữa nearestIntersection và nearestCurve);
 * trước khi pair-wise giao điểm, prefilter ứng viên theo khoảng cách
 * distPointToPrimitive(pos) ≤ tol·1.5 — giao điểm cách con trỏ ≤ tol buộc
 * cả 2 primitive của nó qua vòng lọc này nên không có false negative.
 */
export class SmartPicker {
  /** Hệ số an toàn cho prefilter ứng viên (phòng sai số số học). */
  static readonly PREFILTER_FACTOR = 1.5;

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

    // Dựng maps + primitives ĐÚNG 1 LẦN cho cả pick (trước đây 2 lần/pick)
    this.refreshLookupMaps();
    this.builtPrims = this.curvePrimitives();
    try {
      const hit =
        this.nearestIntersection(pos, tol) ?? this.nearestCurve(pos, tol);
      if (hit?.kind === 'intersection') {
        target.intersection = hit.value;
      } else if (hit?.kind === 'object') {
        target.object = hit.value;
      }
    } finally {
      this.builtPrims = null;
    }
    return target;
  }

  /**
   * GĐ9: hit-test NHÃN ĐIỂM theo tọa độ màn hình (client). SmartPicker.pick
   * chỉ thấy hình học nên nhãn bị coi là "vùng trống" — hàm này cho main.ts
   * phân biệt "bấm vào nhãn" (để JSXGraph tự kéo, ignoreLabels:false) với
   * "bấm vùng trống" (mở pan). Đọc bbox DOM `<text>` nên đúng cả khi nhãn đã
   * bị user kéo lệch khỏi offset mặc định.
   */
  pickLabelAt(evt: { clientX: number; clientY: number }, padPx = 3): JXG.Text | null {
    for (const m of this.managedElements()) {
      if (!POINT_EL_TYPES.includes(m.record.elType)) continue;
      const label = (m.element as unknown as { label?: JXG.Text }).label;
      const node = label?.rendNode as SVGTextElement | undefined;
      if (!node || !node.isConnected) continue;
      const r = node.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue; // ẩn (display:none)
      if (
        evt.clientX >= r.left - padPx &&
        evt.clientX <= r.right + padPx &&
        evt.clientY >= r.top - padPx &&
        evt.clientY <= r.bottom + padPx
      ) {
        return label ?? null;
      }
    }
    return null;
  }

  /**
   * GĐ11: hit-test PHẦN TỬ CHỮ (elType 'text') theo tọa độ màn hình —
   * SmartPicker.pick không thấy text nên double-click-sửa-ở main.ts dùng hàm này.
   * Trả về element JXG.Text trúng bbox DOM (đúng cả khi chữ đã bị kéo lệch).
   */
  pickTextAt(evt: { clientX: number; clientY: number }, padPx = 4): JXG.Text | null {
    for (const m of this.managedElements()) {
      if (m.record.elType !== 'text') continue;
      const node = (m.element as JXG.Text).rendNode as unknown as SVGTextElement | undefined;
      if (!node || !node.isConnected) continue;
      const r = node.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue; // ẩn (display:none)
      if (
        evt.clientX >= r.left - padPx &&
        evt.clientX <= r.right + padPx &&
        evt.clientY >= r.top - padPx &&
        evt.clientY <= r.bottom + padPx
      ) {
        return m.element as JXG.Text;
      }
    }
    return null;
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
  /** Bảng primitives dựng 1 lần trong phạm vi 1 pick — null ngoài pick(). */
  private builtPrims: Map<string, Primitive[]> | null = null;

  private nearestIntersection(
    pos: Vec2,
    tol: number,
  ): { kind: 'intersection'; value: IntersectionHit; dist: number } | undefined {
    const prims = this.builtPrims ?? this.curvePrimitives();
    let best:
      | { kind: 'intersection'; value: IntersectionHit; dist: number }
      | undefined;

    // Prefilter ứng viên: chỉ pair-wise các primitive đi qua lân cận con trỏ.
    // Giao điểm P ∈ a ∩ b với |P − pos| ≤ tol ⇒ dist(a,pos) ≤ tol và
    // dist(b,pos) ≤ tol ⇒ cả hai đều sống sót qua ngưỡng tol·1.5.
    const limit = tol * SmartPicker.PREFILTER_FACTOR;
    const candidates: Array<{ el: JXG.GeometryElement; prim: Primitive }> = [];
    for (const [id, list] of prims) {
      const el = this.jxgObjects.get(id);
      if (!el || list.length === 0) continue;
      let near = false;
      for (const prim of list) {
        if (distPointToPrimitive(pos, prim) <= limit) {
          near = true;
          break;
        }
      }
      if (!near) continue;
      for (const prim of list) candidates.push({ el, prim });
    }

    for (let i = 0; i < candidates.length; i++) {
      for (let j = i + 1; j < candidates.length; j++) {
        const ca = candidates[i];
        const cb = candidates[j];
        if (ca.el === cb.el) continue;
        // Chỉ bỏ giao điểm TRÙNG điểm cha chung (đã là điểm có sẵn). Trước đây bỏ
        // cả cặp → mất giao điểm thứ 2, vd đường thẳng qua A cắt (O) đi qua A.
        const shared = this.sharedParentPoints(ca.el, cb.el);
        for (const pt of intersectPrimitives(ca.prim, cb.prim)) {
          if (shared.some((q) => Math.hypot(q.x - pt.x, q.y - pt.y) < 1e-6)) continue;
          const d = Math.hypot(pt.x - pos.x, pt.y - pos.y);
          if (d <= tol && (!best || d < best.dist)) {
            best = { kind: 'intersection', value: { a: ca.el, b: cb.el, pos: pt }, dist: d };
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
    const prims = this.builtPrims ?? this.curvePrimitives();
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

  /** Vị trí các ĐIỂM cha chung của 2 đối tượng. */
  private sharedParentPoints(a: JXG.GeometryElement, b: JXG.GeometryElement): Vec2[] {
    const parentsOf = (el: JXG.GeometryElement): string[] => {
      const m = this.managedMap.get(el.id);
      return m ? m.record.parentIds : [];
    };
    const pa = new Set(parentsOf(a));
    const out: Vec2[] = [];
    for (const id of parentsOf(b)) {
      if (!pa.has(id)) continue;
      const el = this.jxgObjects.get(id);
      if (el && POINT_EL_TYPES.includes(el.elType ?? '')) out.push(pointPosition(el as JXG.Point));
    }
    return out;
  }
}

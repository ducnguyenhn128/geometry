import JXG from 'jsxgraph';
import type { GeoBoard } from './board';
import { ConstructionLog } from './construction-log';
import { NameRegistry } from './naming';
import type { CreationRecord, GeoElementType, ManagedElement } from './types';
import { formatNumber } from '../utils/math';

/** elType lấy tên từ NameRegistry khi tạo — phải trả tên lại khi xóa. */
const NAMED_POINT_TYPES: GeoElementType[] = ['point', 'glider', 'intersection', 'midpoint'];

const TICK_SPACING = 0.12;
const TICK_HALF_LEN = 0.09;
const MEASUREMENT_ATTRS = {
  fontSize: 13,
  strokeColor: '#1e293b',
  anchorX: 'middle',
  anchorY: 'middle',
  fixed: true,
  highlight: false,
} as const;

const tickMarkGeometry = (
  segment: JXG.Line,
  count: number,
): { x: number[]; y: number[] } => {
  const dx = segment.point2.X() - segment.point1.X();
  const dy = segment.point2.Y() - segment.point1.Y();
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const nx = -uy;
  const ny = ux;
  const midx = (segment.point1.X() + segment.point2.X()) / 2;
  const midy = (segment.point1.Y() + segment.point2.Y()) / 2;
  const x: number[] = [];
  const y: number[] = [];
  for (let i = 0; i < count; i++) {
    const off = (i - (count - 1) / 2) * TICK_SPACING;
    const cx = midx + ux * off;
    const cy = midy + uy * off;
    x.push(cx - nx * TICK_HALF_LEN, cx + nx * TICK_HALF_LEN, NaN);
    y.push(cy - ny * TICK_HALF_LEN, cy + ny * TICK_HALF_LEN, NaN);
  }
  return { x, y };
};

const angleBisectorDir = (
  armStart: JXG.Point,
  vertex: JXG.Point,
  armEnd: JXG.Point,
): { x: number; y: number } => {
  const d1 = { x: armStart.X() - vertex.X(), y: armStart.Y() - vertex.Y() };
  const d2 = { x: armEnd.X() - vertex.X(), y: armEnd.Y() - vertex.Y() };
  const l1 = Math.hypot(d1.x, d1.y) || 1;
  const l2 = Math.hypot(d2.x, d2.y) || 1;
  const sum = { x: d1.x / l1 + d2.x / l2, y: d1.y / l1 + d2.y / l2 };
  const len = Math.hypot(sum.x, sum.y);
  return len < 1e-6 ? { x: -d1.y / l1, y: d1.x / l1 } : { x: sum.x / len, y: sum.y / len };
};

export const THEME = {
  primary: '#2563eb',
  ink: '#1e293b',
  selection: '#f59e0b',
  fillBlue: '#3b82f6',
} as const;

const POINT_ATTRS = {
  size: 3,
  strokeColor: THEME.primary,
  fillColor: THEME.primary,
  highlightStrokeColor: THEME.selection,
  highlightFillColor: THEME.selection,
  label: { fontSize: 13, offset: [8, 8] },
};

const CURVE_ATTRS = {
  strokeColor: THEME.ink,
  strokeWidth: 2,
  highlightStrokeColor: THEME.selection,
};

type Listener<T> = (payload: T) => void;

/**
 * Lớp duy nhất được phép tạo/xóa phần tử hình học.
 * Mọi phép tạo đi qua đây đều: áp theme, cấp tên nhãn, ghi construction log.
 */
export class GeometryFactory {
  private managed = new Map<string, ManagedElement>();
  private ghosts = new Set<JXG.GeometryElement>();
  private interactive = true;
  private createdListeners = new Set<Listener<ManagedElement>>();
  private removedListeners = new Set<Listener<string>>();

  constructor(
    private readonly board: GeoBoard,
    private readonly log: ConstructionLog,
    private readonly names: NameRegistry,
  ) {}

  get jxgBoard(): JXG.Board {
    return this.board.jxgBoard;
  }

  get isInteractive(): boolean {
    return this.interactive;
  }

  private createEl<T extends JXG.GeometryElement>(
    jxgType: string,
    parents: unknown[],
    attrs: Record<string, unknown> = {},
  ): T {
    return this.jxgBoard.create(jxgType, parents as never, attrs as never) as T;
  }

  getElementById(id: string): JXG.GeometryElement | undefined {
    return this.managed.get(id)?.element;
  }

  onCreated(listener: Listener<ManagedElement>): () => void {
    this.createdListeners.add(listener);
    return () => this.createdListeners.delete(listener);
  }

  onRemoved(listener: Listener<string>): () => void {
    this.removedListeners.add(listener);
    return () => this.removedListeners.delete(listener);
  }

  getAllManaged(): ManagedElement[] {
    return [...this.managed.values()];
  }

  findManaged(element: JXG.GeometryElement): ManagedElement | undefined {
    return this.managed.get(element.id);
  }

  isGhost(el: JXG.GeometryElement): boolean {
    return this.ghosts.has(el);
  }

  createFreePoint(x: number, y: number): JXG.Point {
    const name = this.names.take();
    const el = this.createEl<JXG.Point>('point', [x, y], {
      ...POINT_ATTRS,
      name,
      fixed: !this.interactive,
      snapToGrid: this.board.isSnapEnabled,
    });
    return this.manage(el, 'point', 'point', [], { x, y }) as JXG.Point;
  }

  createGlider(x: number, y: number, onEl: JXG.GeometryElement): JXG.Point {
    const name = this.names.take();
    const el = this.jxgBoard.create('glider', [x, y, onEl], {
      ...POINT_ATTRS,
      name,
      snapToGrid: false,
      fixed: !this.interactive,
    }) as JXG.Point;
    return this.manage(el, 'glider', 'glider', [onEl.id], {}) as JXG.Point;
  }

  createIntersection(a: JXG.GeometryElement, b: JXG.GeometryElement, index: number): JXG.Point {
    const name = this.names.take();
    const el = this.jxgBoard.create('intersection', [a, b, index], {
      ...POINT_ATTRS,
      name,
      size: 2,
      fixed: !this.interactive,
    }) as JXG.Point;
    return this.manage(el, 'intersection', 'intersection', [a.id, b.id], { index }) as JXG.Point;
  }

  createSegment(p1: JXG.Point, p2: JXG.Point): JXG.Line {
    const el = this.jxgBoard.create('segment', [p1, p2], {
      ...CURVE_ATTRS,
      fixed: !this.interactive,
    }) as JXG.Line;
    return this.manage(el, 'segment', 'segment', [p1.id, p2.id], {}) as JXG.Line;
  }

  createLine(p1: JXG.Point, p2: JXG.Point): JXG.Line {
    const el = this.jxgBoard.create('line', [p1, p2], {
      ...CURVE_ATTRS,
      strokeWidth: 1.5,
      dash: 0,
      fixed: !this.interactive,
    }) as JXG.Line;
    return this.manage(el, 'line', 'line', [p1.id, p2.id], {}) as JXG.Line;
  }

  createRay(p1: JXG.Point, p2: JXG.Point): JXG.Line {
    const el = this.jxgBoard.create('ray', [p1, p2], {
      ...CURVE_ATTRS,
      strokeWidth: 1.5,
      fixed: !this.interactive,
    }) as JXG.Line;
    return this.manage(el, 'ray', 'ray', [p1.id, p2.id], {}) as JXG.Line;
  }

  createCircleCenterPoint(center: JXG.Point, boundary: JXG.Point): JXG.Circle {
    const el = this.jxgBoard.create('circle', [center, boundary], {
      ...CURVE_ATTRS,
      fixed: !this.interactive,
    }) as JXG.Circle;
    return this.manage(el, 'circle', 'circle', [center.id, boundary.id], {}) as JXG.Circle;
  }

  createCircumcircle(p1: JXG.Point, p2: JXG.Point, p3: JXG.Point): JXG.Circle {
    const el = this.jxgBoard.create('circle', [p1, p2, p3], {
      ...CURVE_ATTRS,
      fixed: !this.interactive,
    }) as JXG.Circle;
    return this.manage(el, 'circle', 'circumcircle', [p1.id, p2.id, p3.id], {}) as JXG.Circle;
  }

  createArcThroughPoints(start: JXG.Point, through: JXG.Point, end: JXG.Point): JXG.Arc {
    const el = this.jxgBoard.create('circumcirclearc', [start, through, end], {
      ...CURVE_ATTRS,
      useDirection: true,
      fixed: !this.interactive,
    }) as JXG.Arc;
    return this.manage(
      el,
      'arc',
      'circumcirclearc',
      [start.id, through.id, end.id],
      {},
    ) as JXG.Arc;
  }

  createPolygon(points: JXG.Point[]): JXG.Polygon {
    const el = this.jxgBoard.create('polygon', points, {
      fillColor: THEME.fillBlue,
      fillOpacity: 0.12,
      highlightFillOpacity: 0.25,
      borders: { ...CURVE_ATTRS },
      name: '',
      withLabel: false,
      fixed: !this.interactive,
    }) as JXG.Polygon;
    return this.manage(el, 'polygon', 'polygon', points.map((p) => p.id), {}) as JXG.Polygon;
  }

  createAngle(armStart: JXG.Point, vertex: JXG.Point, armEnd: JXG.Point): JXG.Angle {
    const el = this.jxgBoard.create('angle', [armStart, vertex, armEnd], {
      radius: 'auto',
      name: '',
      strokeColor: THEME.primary,
      strokeWidth: 1.5,
      fillColor: THEME.primary,
      fillOpacity: 0.18,
      withLabel: false,
      fixed: !this.interactive,
    }) as JXG.Angle;
    return this.manage(
      el,
      'angle',
      'angle',
      [armStart.id, vertex.id, armEnd.id],
      {},
    ) as JXG.Angle;
  }

  createText(x: number, y: number, content: string): JXG.Text {
    const el = this.jxgBoard.create('text', [x, y, content], {
      fontSize: 14,
      strokeColor: THEME.ink,
      anchorX: 'left',
      anchorY: 'middle',
      highlightStrokeColor: THEME.selection,
      fixed: !this.interactive,
    }) as JXG.Text;
    return this.manage(el, 'text', 'text', [], { content }) as JXG.Text;
  }

  // --- GĐ2: phép dựng ---

  createMidpoint(a: JXG.Point, b: JXG.Point): JXG.Point {
    const name = this.names.take();
    const el = this.createEl<JXG.Point>('midpoint', [a, b], {
      ...POINT_ATTRS,
      name,
      fixed: !this.interactive,
    });
    return this.manage(el, 'midpoint', 'midpoint', [a.id, b.id], {}) as JXG.Point;
  }

  createPerpBisector(a: JXG.Point, b: JXG.Point): { midpoint: JXG.Point; line: JXG.Line } {
    const midpoint = this.createMidpoint(a, b);
    const helper = this.jxgBoard.create('line', [a, b], {
      visible: false,
      fixed: true,
      name: '',
      highlight: false,
    }) as JXG.Line;
    const el = this.createEl<JXG.Line>('perpendicular', [helper, midpoint], {
      ...CURVE_ATTRS,
      strokeWidth: 1.5,
      fixed: !this.interactive,
    });
    const line = this.manage(el, 'perpbisector', 'perpendicular', [a.id, b.id], {}) as JXG.Line;
    return { midpoint, line };
  }

  createPerpendicular(line: JXG.Line, point: JXG.Point): JXG.Line {
    const el = this.createEl<JXG.Line>('perpendicular', [line, point], {
      ...CURVE_ATTRS,
      strokeWidth: 1.5,
      fixed: !this.interactive,
    });
    return this.manage(el, 'perpendicular', 'perpendicular', [line.id, point.id], {}) as JXG.Line;
  }

  createAltitude(vertex: JXG.Point, side: JXG.Line): { foot: JXG.Point; segment: JXG.Line } {
    const helper = this.jxgBoard.create('perpendicular', [side, vertex], {
      visible: false,
      fixed: true,
      name: '',
      highlight: false,
    }) as JXG.Line;
    const name = this.names.take();
    const footEl = this.createEl<JXG.Point>('intersection', [helper, side, 0], {
      ...POINT_ATTRS,
      name,
      size: 2,
      fixed: !this.interactive,
    });
    const foot = this.manage(footEl, 'intersection', 'intersection', [vertex.id, side.id], {
      role: 'altitude-foot',
    }) as JXG.Point;
    const segEl = this.createEl<JXG.Line>('segment', [vertex, foot], {
      ...CURVE_ATTRS,
      fixed: !this.interactive,
    });
    const segment = this.manage(segEl, 'segment', 'segment', [vertex.id, foot.id], {
      role: 'altitude',
    }) as JXG.Line;
    return { foot, segment };
  }

  createParallel(line: JXG.Line, point: JXG.Point): JXG.Line {
    const el = this.createEl<JXG.Line>('parallel', [line, point], {
      ...CURVE_ATTRS,
      strokeWidth: 1.5,
      fixed: !this.interactive,
    });
    return this.manage(el, 'parallel', 'parallel', [line.id, point.id], {}) as JXG.Line;
  }

  createAngleBisector(armStart: JXG.Point, vertex: JXG.Point, armEnd: JXG.Point): JXG.Line {
    const el = this.createEl<JXG.Line>('bisector', [armStart, vertex, armEnd], {
      ...CURVE_ATTRS,
      strokeWidth: 1.5,
      fixed: !this.interactive,
    });
    return this.manage(
      el,
      'bisector',
      'bisector',
      [armStart.id, vertex.id, armEnd.id],
      {},
    ) as JXG.Line;
  }

  /** Điểm trong vòng → lỗi thân thiện; trên vòng → 1 tiếp tuyến; ngoài → 2 tiếp tuyến. */
  createTangents(circle: JXG.Circle, point: JXG.Point): JXG.Line[] | { error: string } {
    const r = circle.Radius();
    const dist = Math.hypot(point.X() - circle.center.X(), point.Y() - circle.center.Y());
    const eps = Math.max(r * 1e-6, 1e-6);
    if (dist < r - eps) {
      return { error: 'Điểm nằm trong đường tròn — không có tiếp tuyến' };
    }
    if (Math.abs(dist - r) <= eps) {
      const el = this.createEl<JXG.Line>('tangent', [point, circle], {
        ...CURVE_ATTRS,
        strokeWidth: 1.5,
        fixed: !this.interactive,
      });
      return [this.manage(el, 'tangent', 'tangent', [circle.id, point.id], {}) as JXG.Line];
    }
    return [0, 1].map((index) => {
      const el = this.createEl<JXG.Line>('tangentto', [circle, point, index], {
        ...CURVE_ATTRS,
        strokeWidth: 1.5,
        fixed: !this.interactive,
      });
      return this.manage(el, 'tangent', 'tangentto', [circle.id, point.id], {
        index,
      }) as JXG.Line;
    });
  }

  // --- GĐ2: style + hiển thị đo ---

  setStyle(element: JXG.GeometryElement, style: Record<string, unknown>): void {
    element.setAttribute(style as never);
    const entry = this.managed.get(element.id);
    if (entry) {
      entry.record.params.style = {
        ...(entry.record.params.style as Record<string, unknown> | undefined),
        ...style,
      };
    }
  }

  renameElement(element: JXG.GeometryElement, newName: string): boolean {
    if (!this.names.rename(element.name, newName)) return false;
    element.setAttribute({ name: newName } as never);
    return true;
  }

  createLengthMeasurement(segment: JXG.Line): JXG.Text {
    const el = this.jxgBoard.create(
      'text',
      [
        () => (segment.point1.X() + segment.point2.X()) / 2,
        () => (segment.point1.Y() + segment.point2.Y()) / 2,
        () => formatNumber(segment.point1.Dist(segment.point2)),
      ],
      { ...MEASUREMENT_ATTRS, anchorY: 'bottom' },
    ) as JXG.Text;
    return this.manage(el, 'measurement', 'text', [segment.id], { kind: 'length' }) as JXG.Text;
  }

  createAngleMeasurement(
    armStart: JXG.Point,
    vertex: JXG.Point,
    armEnd: JXG.Point,
    angle: JXG.Angle,
  ): JXG.Text {
    const radius = 0.7;
    const el = this.jxgBoard.create(
      'text',
      [
        () => vertex.X() + angleBisectorDir(armStart, vertex, armEnd).x * radius,
        () => vertex.Y() + angleBisectorDir(armStart, vertex, armEnd).y * radius,
        () => `${formatNumber((angle.Value() * 180) / Math.PI, 1)}°`,
      ],
      MEASUREMENT_ATTRS,
    ) as JXG.Text;
    return this.manage(el, 'measurement', 'text', [angle.id], { kind: 'angle' }) as JXG.Text;
  }

  createTickMark(segment: JXG.Line, count: 1 | 2 | 3): JXG.Curve {
    const el = this.jxgBoard.create('curve', [[0], [0]], {
      strokeColor: THEME.ink,
      strokeWidth: 1.5,
      highlight: false,
      fixed: true,
    }) as JXG.Curve;
    el.updateDataArray = function (this: JXG.Curve) {
      const { x, y } = tickMarkGeometry(segment, count);
      this.dataX = x;
      this.dataY = y;
    };
    return this.manage(el, 'tickmark', 'curve', [segment.id], { count }) as JXG.Curve;
  }

  createGhostPoint(x: number, y: number): JXG.Point {
    const el = this.jxgBoard.create('point', [x, y], {
      name: '',
      visible: false,
      fixed: true,
      highlight: false,
      layer: 9,
    });
    this.ghosts.add(el);
    return el;
  }

  moveGhost(point: JXG.Point, x: number, y: number): void {
    point.setPosition(JXG.COORDS_BY_USER, [x, y]);
    this.jxgBoard.update();
  }

  removeGhost(point: JXG.Point): void {
    this.ghosts.delete(point);
    this.jxgBoard.removeObject(point);
  }

  remove(element: JXG.GeometryElement): void {
    const cascade = this.collectDescendants(element);
    for (const el of [element, ...cascade]) {
      const entry = this.managed.get(el.id);
      if (!entry) continue;
      if (NAMED_POINT_TYPES.includes(entry.record.elType)) {
        if (entry.element.name) this.names.release(entry.element.name);
      }
      this.managed.delete(el.id);
      this.log.markRemoved(entry.uid);
      this.removedListeners.forEach((l) => l(el.id));
    }
    this.jxgBoard.removeObject([element, ...cascade]);
  }

  setInteractivity(enabled: boolean): void {
    this.interactive = enabled;
    const axes = this.board.jxgBoard.defaultAxes as unknown as Record<string, unknown>;
    for (const el of this.jxgBoard.objectsList as JXG.GeometryElement[]) {
      if (el.elType === 'grid') continue;
      if (el === axes.x || el === axes.y) continue;
      if (this.isGhost(el)) continue;
      el.setAttribute({ fixed: !enabled });
    }
  }

  private collectDescendants(element: JXG.GeometryElement): JXG.GeometryElement[] {
    const out: JXG.GeometryElement[] = [];
    const walk = (parent: JXG.GeometryElement): void => {
      const children =
        (parent as unknown as { childElements?: Record<string, JXG.GeometryElement> })
          .childElements ?? {};
      for (const child of Object.values(children)) {
        out.push(child);
        walk(child);
      }
    };
    walk(element);
    return out.filter((el) => this.managed.has(el.id));
  }

  private manage(
    element: JXG.GeometryElement,
    elType: GeoElementType,
    jxgType: string,
    parentIds: string[],
    params: Record<string, unknown>,
  ): JXG.GeometryElement {
    const record: CreationRecord = { uid: element.id, elType, jxgType, parentIds, params };
    this.managed.set(element.id, { uid: element.id, element, record });
    const entry = this.managed.get(element.id)!;
    this.log.add(record);
    this.createdListeners.forEach((l) => l(entry));
    return element;
  }
}

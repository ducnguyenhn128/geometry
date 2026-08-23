import JXG from 'jsxgraph';
import type { GeoBoard } from './board';
import { ConstructionLog } from './construction-log';
import { NameRegistry } from './naming';
import type { CreationRecord, GeoElementType, ManagedElement } from './types';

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
      if (entry.record.elType === 'point' || entry.element.elType === 'glider') {
        const label = entry.element.getAttribute('name') as string | undefined;
        if (label) this.names.release(label);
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

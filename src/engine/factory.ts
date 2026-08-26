import JXG from 'jsxgraph';
import type { Vec2 } from '../geometry/math';
import type { GeoBoard } from './board';
import { HistoryManager } from './history';
import { NameRegistry } from './naming';
import type {
  CreationRecord,
  GeoElementType,
  HistoryOp,
  ManagedElement,
} from './types';
import { syncMultilineText } from './text-multiline';
import { formatNumber } from '../utils/math';

/** elType lấy tên từ NameRegistry khi tạo — phải trả tên lại khi xóa. */
const NAMED_POINT_TYPES: GeoElementType[] = ['point', 'glider', 'intersection', 'midpoint'];

/** Vị trí draggable đồng bộ vào params để save/load tái tạo đúng. */
const POSITIONED_TYPES: GeoElementType[] = ['point', 'glider', 'text'];

const HELPER_ATTRS = {
  visible: false,
  fixed: true,
  name: '',
  highlight: false,
} as const;

const TICK_SPACING = 0.12;
const TICK_HALF_LEN = 0.09;
const MEASUREMENT_ATTRS = {
  strokeColor: '#1e293b',
  anchorX: 'middle',
  anchorY: 'middle',
  fixed: true,
  highlight: false,
  display: 'internal',
} as const;

// --- GĐ9: cỡ chữ tổng thể ---
/** Cỡ chữ GỐC (trước khi nhân hệ số tổng thể fontScale). */
const BASE_POINT_LABEL_FONT = 13;
const BASE_MEASUREMENT_FONT = 13;
/** Fallback cho text không ghi rõ fontSize (file cũ trước GĐ11). */
const BASE_TEXT_FONT = 14;
export const FONT_SIZE_MIN = 8;
// GĐ11: preset chữ lên tới 60px gốc × fontScale tới 300% = 180 → trần nâng từ 72.
export const FONT_SIZE_MAX = 180;
export const FONT_SCALE_MIN = 0.5;
export const FONT_SCALE_MAX = 3;
/** Các mức cỡ chữ tổng thể của cụm A−/%/A+ ở header (hệ số). */
export const FONT_SCALE_PRESETS = [0.75, 1, 1.25, 1.5, 2];

const clampFontSize = (v: number): number =>
  Math.min(FONT_SIZE_MAX, Math.max(FONT_SIZE_MIN, Math.round(v)));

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
  // GĐ9: label.fixed=false để kéo nhãn độc lập điểm cha (board ignoreLabels:false).
  // Tool vẽ vẫn khóa qua setInteractivity(false) — vòng lặp quét cả label con.
  label: { fontSize: BASE_POINT_LABEL_FONT, offset: [8, 8], display: 'internal', fixed: false },
};

const CURVE_ATTRS = {
  strokeColor: THEME.ink,
  strokeWidth: 2,
  highlightStrokeColor: THEME.selection,
};

type Listener<T> = (payload: T) => void;

/**
 * Options ép lại uid/tên khi dựng lại phần tử từ record (replay/save-load).
 * `reuse` cho phép manage() dùng lại chính record của op thay vì tạo mới.
 */
interface CreateOpts {
  uid?: string;
  name?: string;
  reuse?: CreationRecord;
}

/** GĐ11: opts riêng cho text — fontSizePx là px GỐC (chưa nhân fontScale). */
interface TextCreateOpts extends CreateOpts {
  fontSizePx?: number;
}

/**
 * Lớp duy nhất được phép tạo/xóa phần tử hình học.
 * Mọi phép tạo đi qua đây đều: áp theme, cấp tên nhãn, ghi history op.
 * Undo/redo = dịch cursor trong HistoryManager rồi rebuildFromHistory().
 */
export class GeometryFactory {
  private managed = new Map<string, ManagedElement>();
  private ghosts = new Set<JXG.GeometryElement>();
  private interactive = true;
  /** GĐ9: hệ số cỡ chữ tổng thể — default khi tạo chữ mới (xem setGlobalFontScale). */
  private fontScale = 1;
  /** false khi đang replay/load — mọi thao tác vẫn chạy nhưng không push op. */
  private recording = true;
  private createdListeners = new Set<Listener<ManagedElement>>();
  private removedListeners = new Set<Listener<string>>();

  constructor(
    private readonly board: GeoBoard,
    private readonly history: HistoryManager,
    private readonly names: NameRegistry,
  ) {}

  get jxgBoard(): JXG.Board {
    return this.board.jxgBoard;
  }

  get isInteractive(): boolean {
    return this.interactive;
  }

  /** GĐ9: hệ số cỡ chữ tổng thể hiện tại (1 = 100%). */
  get globalFontScale(): number {
    return this.fontScale;
  }

  setLogging(enabled: boolean): void {
    this.recording = enabled;
  }

  private createEl<T extends JXG.GeometryElement>(
    jxgType: string,
    parents: unknown[],
    attrs: Record<string, unknown> = {},
  ): T {
    return this.jxgBoard.create(jxgType, parents as never, attrs as never) as T;
  }

  /** Gộp uid/name ép buộc vào attributes khi dựng lại từ record. */
  private attrs(opts: CreateOpts | undefined, base: Record<string, unknown>): Record<string, unknown> {
    const merged = { ...base };
    if (opts?.uid) merged.id = opts.uid;
    if (opts?.name && !('name' in base)) merged.name = opts.name;
    return merged;
  }

  /** Tên cụ thể cho lần dựng lại; undefined → caller tự cấp từ pool. */
  private prepareName(opts?: CreateOpts): string | undefined {
    if (opts?.name === undefined) return undefined;
    this.names.takeSpecific(opts.name);
    return opts.name;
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

  createFreePoint(x: number, y: number, opts?: CreateOpts): JXG.Point {
    const name = this.prepareName(opts) ?? this.names.take();
    const el = this.createEl<JXG.Point>(
      'point',
      [x, y],
      this.attrs(opts, {
        ...this.pointAttrs(),
        name,
        fixed: !this.interactive,
        snapToGrid: this.board.isSnapEnabled,
      }),
    );
    return this.manage(el, 'point', 'point', [], { x, y }, opts?.reuse) as JXG.Point;
  }

  createGlider(x: number, y: number, onEl: JXG.GeometryElement, opts?: CreateOpts): JXG.Point {
    const name = this.prepareName(opts) ?? this.names.take();
    const el = this.jxgBoard.create(
      'glider',
      [x, y, onEl],
      this.attrs(opts, {
        ...this.pointAttrs(),
        name,
        snapToGrid: false,
        fixed: !this.interactive,
      }),
    ) as JXG.Point;
    return this.manage(el, 'glider', 'glider', [onEl.id], { x, y }, opts?.reuse) as JXG.Point;
  }

  createIntersection(
    a: JXG.GeometryElement,
    b: JXG.GeometryElement,
    index: number,
    opts?: CreateOpts,
  ): JXG.Point {
    const name = this.prepareName(opts) ?? this.names.take();
    const el = this.jxgBoard.create(
      'intersection',
      [a, b, index],
      this.attrs(opts, {
        ...this.pointAttrs(),
        name,
        size: 2,
        fixed: !this.interactive,
      }),
    ) as JXG.Point;
    return this.manage(
      el,
      'intersection',
      'intersection',
      [a.id, b.id],
      { index },
      opts?.reuse,
    ) as JXG.Point;
  }

  createSegment(p1: JXG.Point, p2: JXG.Point, opts?: CreateOpts): JXG.Line {
    const el = this.createEl<JXG.Line>(
      'segment',
      [p1, p2],
      this.attrs(opts, { ...CURVE_ATTRS, fixed: !this.interactive }),
    );
    return this.manage(el, 'segment', 'segment', [p1.id, p2.id], {}, opts?.reuse) as JXG.Line;
  }

  createLine(p1: JXG.Point, p2: JXG.Point, opts?: CreateOpts): JXG.Line {
    const el = this.createEl<JXG.Line>(
      'line',
      [p1, p2],
      this.attrs(opts, {
        ...CURVE_ATTRS,
        strokeWidth: 1.5,
        dash: 0,
        fixed: !this.interactive,
      }),
    );
    return this.manage(el, 'line', 'line', [p1.id, p2.id], {}, opts?.reuse) as JXG.Line;
  }

  createRay(p1: JXG.Point, p2: JXG.Point, opts?: CreateOpts): JXG.Line {
    // JSXGraph KHÔNG có element type 'ray' — tia = line thẳng 1 đầu
    const el = this.createEl<JXG.Line>(
      'line',
      [p1, p2],
      this.attrs(opts, {
        ...CURVE_ATTRS,
        strokeWidth: 1.5,
        straightFirst: false,
        straightLast: true,
        fixed: !this.interactive,
      }),
    );
    return this.manage(el, 'ray', 'line', [p1.id, p2.id], {}, opts?.reuse) as JXG.Line;
  }

  createCircleCenterPoint(center: JXG.Point, boundary: JXG.Point, opts?: CreateOpts): JXG.Circle {
    const el = this.createEl<JXG.Circle>(
      'circle',
      [center, boundary],
      this.attrs(opts, { ...CURVE_ATTRS, fixed: !this.interactive }),
    );
    return this.manage(
      el,
      'circle',
      'circle',
      [center.id, boundary.id],
      {},
      opts?.reuse,
    ) as JXG.Circle;
  }

  createCircumcircle(p1: JXG.Point, p2: JXG.Point, p3: JXG.Point, opts?: CreateOpts): JXG.Circle {
    const el = this.createEl<JXG.Circle>(
      'circle',
      [p1, p2, p3],
      this.attrs(opts, { ...CURVE_ATTRS, fixed: !this.interactive }),
    );
    return this.manage(
      el,
      'circle',
      'circumcircle',
      [p1.id, p2.id, p3.id],
      {},
      opts?.reuse,
    ) as JXG.Circle;
  }

  createArcThroughPoints(
    start: JXG.Point,
    through: JXG.Point,
    end: JXG.Point,
    opts?: CreateOpts,
  ): JXG.Arc {
    const el = this.createEl<JXG.Arc>(
      'circumcirclearc',
      [start, through, end],
      this.attrs(opts, { ...CURVE_ATTRS, useDirection: true, fixed: !this.interactive }),
    );
    return this.manage(
      el,
      'arc',
      'circumcirclearc',
      [start.id, through.id, end.id],
      {},
      opts?.reuse,
    ) as JXG.Arc;
  }

  createPolygon(points: JXG.Point[], opts?: CreateOpts): JXG.Polygon {
    const el = this.jxgBoard.create(
      'polygon',
      points,
      this.attrs(opts, {
        fillColor: THEME.fillBlue,
        fillOpacity: 0.12,
        highlightFillOpacity: 0.25,
        borders: { ...CURVE_ATTRS },
        name: '',
        withLabel: false,
        fixed: !this.interactive,
      }),
    ) as JXG.Polygon;
    return this.manage(
      el,
      'polygon',
      'polygon',
      points.map((p) => p.id),
      {},
      opts?.reuse,
    ) as JXG.Polygon;
  }

  createAngle(armStart: JXG.Point, vertex: JXG.Point, armEnd: JXG.Point, opts?: CreateOpts): JXG.Angle {
    const el = this.jxgBoard.create(
      'angle',
      [armStart, vertex, armEnd],
      this.attrs(opts, {
        radius: 'auto',
        name: '',
        strokeColor: THEME.primary,
        strokeWidth: 1.5,
        fillColor: THEME.primary,
        fillOpacity: 0.18,
        withLabel: false,
        fixed: !this.interactive,
      }),
    ) as JXG.Angle;
    return this.manage(
      el,
      'angle',
      'angle',
      [armStart.id, vertex.id, armEnd.id],
      {},
      opts?.reuse,
    ) as JXG.Angle;
  }

  /**
   * GĐ8: dấu góc vuông — element angle với radius cố định nhỏ. JSXGraph mặc định
   * `orthoType:'square'` + sensitivity 1° → góc ≈90° tự vẽ ô vuông, lệch thì về sector.
   * `params.role='right-angle'` để exporter sinh \tkzMarkRightAngle / ô vuông.
   *
   * Bugfix 270°: JSXGraph vẽ sector CCW từ cánh 1 → cánh 2. Nếu thứ tự cánh cho
   * sweep CCW = 270° thì `trueAngle` = 270, không rơi vào ngưỡng ortho → ra
   * sector pac-man. Đo cross-product (armStart−v)×(armEnd−v): âm → hoán đổi hai
   * cánh để sweep CCW = 90°. Idempotent với replay (đã swap thì cross > 0).
   */
  createRightAngleMark(
    armStart: JXG.Point,
    vertex: JXG.Point,
    armEnd: JXG.Point,
    opts?: CreateOpts,
  ): JXG.Angle {
    const cross =
      (armStart.X() - vertex.X()) * (armEnd.Y() - vertex.Y()) -
      (armStart.Y() - vertex.Y()) * (armEnd.X() - vertex.X());
    const [s, e] = cross < 0 ? [armEnd, armStart] : [armStart, armEnd];
    const el = this.jxgBoard.create(
      'angle',
      [s, vertex, e],
      this.attrs(opts, {
        radius: 0.4,
        name: '',
        strokeColor: THEME.primary,
        strokeWidth: 1.5,
        fillColor: THEME.primary,
        fillOpacity: 0.15,
        highlightFillOpacity: 0.25,
        withLabel: false,
        orthoType: 'square',
        orthoSensitivity: 2,
        fixed: !this.interactive,
      }),
    ) as JXG.Angle;
    return this.manage(
      el,
      'angle',
      'angle',
      [s.id, vertex.id, e.id],
      { role: 'right-angle' },
      opts?.reuse,
    ) as JXG.Angle;
  }

  createText(x: number, y: number, content: string, opts?: TextCreateOpts): JXG.Text {
    const el = this.createEl<JXG.Text>(
      'text',
      [x, y, content],
      this.attrs(opts, {
        fontSize: this.scaledFont(opts?.fontSizePx ?? BASE_TEXT_FONT),
        strokeColor: THEME.ink,
        anchorX: 'left',
        anchorY: 'middle',
        // Fix GĐ11: tắt highlight JSXGraph — hover/click không nhuộm cam chữ.
        highlight: false,
        fixed: !this.interactive,
        display: 'internal',
      }),
    );
    const managed = this.manage(
      el,
      'text',
      'text',
      [],
      { x, y, content },
      opts?.reuse,
    ) as JXG.Text;
    // GĐ13: nội dung nhiều dòng → dựng tspan (1 dòng = no-op).
    syncMultilineText(managed, content);
    return managed;
  }

  /**
   * GĐ11: sửa nội dung text đã có — mutate record + op `content` cho undo/replay.
   * Nội dung rỗng không được phép (caller xử lý xóa phần tử trước khi gọi).
   */
  updateTextContent(element: JXG.Text, content: string): void {
    const entry = this.managed.get(element.id);
    if (!entry) return;
    const prev = String(entry.record.params.content ?? '');
    if (prev === content) return;
    element.setText(content);
    syncMultilineText(element, content);
    entry.record.params.content = content;
    this.jxgBoard.update();
    if (this.recording) {
      this.history.push({ type: 'content', uid: entry.uid, from: prev, to: content });
    }
  }

  // --- GĐ2: phép dựng ---

  createMidpoint(a: JXG.Point, b: JXG.Point, opts?: CreateOpts): JXG.Point {
    const name = this.prepareName(opts) ?? this.names.take();
    const el = this.createEl<JXG.Point>(
      'midpoint',
      [a, b],
      this.attrs(opts, { ...this.pointAttrs(), name, fixed: !this.interactive }),
    );
    return this.manage(el, 'midpoint', 'midpoint', [a.id, b.id], {}, opts?.reuse) as JXG.Point;
  }

  createPerpBisector(a: JXG.Point, b: JXG.Point): { midpoint: JXG.Point; line: JXG.Line } {
    const midpoint = this.createMidpoint(a, b);
    const line = this.buildPerpBisectorLine(a, b, midpoint);
    return { midpoint, line };
  }

  private buildPerpBisectorLine(
    a: JXG.Point,
    b: JXG.Point,
    midpoint: JXG.Point,
    opts?: CreateOpts,
  ): JXG.Line {
    const helper = this.jxgBoard.create('line', [a, b], HELPER_ATTRS) as JXG.Line;
    const el = this.createEl<JXG.Line>(
      'perpendicular',
      [helper, midpoint],
      this.attrs(opts, { ...CURVE_ATTRS, strokeWidth: 1.5, fixed: !this.interactive }),
    );
    return this.manage(
      el,
      'perpbisector',
      'perpendicular',
      [a.id, b.id],
      { midpointUid: midpoint.id },
      opts?.reuse,
    ) as JXG.Line;
  }

  createPerpendicular(line: JXG.Line, point: JXG.Point, opts?: CreateOpts): JXG.Line {
    const el = this.createEl<JXG.Line>(
      'perpendicular',
      [line, point],
      this.attrs(opts, { ...CURVE_ATTRS, strokeWidth: 1.5, fixed: !this.interactive }),
    );
    return this.manage(
      el,
      'perpendicular',
      'perpendicular',
      [line.id, point.id],
      {},
      opts?.reuse,
    ) as JXG.Line;
  }

  /** GĐ8: opts cho phép ép tên chân đường cao (D/E/F/H) khi dựng mẫu hình. */
  createAltitude(
    vertex: JXG.Point,
    side: JXG.Line,
    opts?: CreateOpts,
  ): { foot: JXG.Point; segment: JXG.Line } {
    const foot = this.buildAltitudeFoot(vertex, side, opts);
    const segment = this.buildAltitudeSegment(vertex, foot);
    return { foot, segment };
  }

  private buildAltitudeFoot(vertex: JXG.Point, side: JXG.Line, opts?: CreateOpts): JXG.Point {
    const helper = this.jxgBoard.create('perpendicular', [side, vertex], HELPER_ATTRS) as JXG.Line;
    const name = this.prepareName(opts) ?? this.names.take();
    const footEl = this.createEl<JXG.Point>(
      'intersection',
      [helper, side, 0],
      this.attrs(opts, { ...this.pointAttrs(), name, size: 2, fixed: !this.interactive }),
    );
    return this.manage(
      footEl,
      'intersection',
      'intersection',
      [vertex.id, side.id],
      { role: 'altitude-foot' },
      opts?.reuse,
    ) as JXG.Point;
  }

  private buildAltitudeSegment(vertex: JXG.Point, foot: JXG.Point, opts?: CreateOpts): JXG.Line {
    const segEl = this.createEl<JXG.Line>(
      'segment',
      [vertex, foot],
      this.attrs(opts, { ...CURVE_ATTRS, fixed: !this.interactive }),
    );
    return this.manage(
      segEl,
      'segment',
      'segment',
      [vertex.id, foot.id],
      { role: 'altitude' },
      opts?.reuse,
    ) as JXG.Line;
  }

  createParallel(line: JXG.Line, point: JXG.Point, opts?: CreateOpts): JXG.Line {
    const el = this.createEl<JXG.Line>(
      'parallel',
      [line, point],
      this.attrs(opts, { ...CURVE_ATTRS, strokeWidth: 1.5, fixed: !this.interactive }),
    );
    return this.manage(
      el,
      'parallel',
      'parallel',
      [line.id, point.id],
      {},
      opts?.reuse,
    ) as JXG.Line;
  }

  createAngleBisector(armStart: JXG.Point, vertex: JXG.Point, armEnd: JXG.Point, opts?: CreateOpts): JXG.Line {
    const el = this.createEl<JXG.Line>(
      'bisector',
      [armStart, vertex, armEnd],
      this.attrs(opts, { ...CURVE_ATTRS, strokeWidth: 1.5, fixed: !this.interactive }),
    );
    return this.manage(
      el,
      'bisector',
      'bisector',
      [armStart.id, vertex.id, armEnd.id],
      {},
      opts?.reuse,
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
      return [this.buildTangentOnCircle(point, circle)];
    }
    return [0, 1].map((index) => this.buildTangentToCircle(circle, point, index));
  }

  private buildTangentOnCircle(point: JXG.Point, circle: JXG.Circle, opts?: CreateOpts): JXG.Line {
    const el = this.createEl<JXG.Line>(
      'tangent',
      [point, circle],
      this.attrs(opts, { ...CURVE_ATTRS, strokeWidth: 1.5, fixed: !this.interactive }),
    );
    return this.manage(
      el,
      'tangent',
      'tangent',
      [circle.id, point.id],
      {},
      opts?.reuse,
    ) as JXG.Line;
  }

  private buildTangentToCircle(
    circle: JXG.Circle,
    point: JXG.Point,
    index: number,
    opts?: CreateOpts,
  ): JXG.Line {
    const el = this.createEl<JXG.Line>(
      'tangentto',
      [circle, point, index],
      this.attrs(opts, { ...CURVE_ATTRS, strokeWidth: 1.5, fixed: !this.interactive }),
    );
    return this.manage(
      el,
      'tangent',
      'tangentto',
      [circle.id, point.id],
      { index },
      opts?.reuse,
    ) as JXG.Line;
  }

  // --- GĐ2: style + hiển thị đo ---

  setStyle(element: JXG.GeometryElement, style: Record<string, unknown>): void {
    this.applyStylePatch(element, style);
    const entry = this.managed.get(element.id);
    if (!entry) return;
    // GĐ13: đổi cỡ chữ của text → đo lại độ rộng từng dòng cho tspan dx.
    if (typeof style.fontSize === 'number' && entry.record.elType === 'text') {
      syncMultilineText(
        element as JXG.Text,
        String(entry.record.params.content ?? ''),
      );
    }
    entry.record.params.style = {
      ...((entry.record.params.style as Record<string, unknown> | undefined) ?? {}),
      ...style,
    };
    if (this.recording) {
      this.history.push({ type: 'style', uid: entry.uid, style: { ...style } });
    }
  }

  /**
   * Áp style patch lên phần tử. Nhóm điểm CÓ NHÃN riêng (point/glider/…):
   * `fontSize` thuộc về element nhãn con chứ không phải visProp của điểm —
   * JSXGraph setAttribute không có case 'label' (chỉ thay visProp.label nguyên
   * object, mất offset và không redraw) nên phải chuyển hướng thủ công.
   */
  private applyStylePatch(element: JXG.GeometryElement, style: Record<string, unknown>): void {
    const entry = this.managed.get(element.id);
    const labelledPoint =
      entry !== undefined && NAMED_POINT_TYPES.includes(entry.record.elType);
    let patch = style;
    if (typeof style.fontSize === 'number' && labelledPoint) {
      const label = (element as unknown as { label?: JXG.Text }).label;
      label?.setAttribute({ fontSize: style.fontSize } as never);
      const rest = { ...style };
      delete rest.fontSize;
      patch = rest;
    }
    if (Object.keys(patch).length > 0) element.setAttribute(patch as never);
  }

  // --- GĐ9: cỡ chữ tổng thể ---

  /** Cỡ chữ tạo mới = cỡ gốc × hệ số tổng thể. */
  private scaledFont(base: number): number {
    return Math.max(1, Math.round(base * this.fontScale));
  }

  /**
   * POINT_ATTRS với label.fontSize động theo fontScale — mọi điểm có nhãn
   * (point/glider/intersection/midpoint) đi qua đây.
   */
  private pointAttrs(): Record<string, unknown> {
    return {
      ...POINT_ATTRS,
      label: { ...POINT_ATTRS.label, fontSize: this.scaledFont(BASE_POINT_LABEL_FONT) },
    };
  }

  /**
   * Đổi HỆ SỐ cỡ chữ tổng thể: nhân lên mọi chữ hiện có (nhãn điểm qua element
   * con `label`, text/measurement trực tiếp) rồi BAKE kết quả vào
   * `record.params.style.fontSize` — nếu không bake, replay undo/redo và
   * save/load dựng lại từ default sẽ reset về cỡ gốc. Không ghi history op:
   * đây là setting dự án (giống lưới/zoom), không phải thao tác dựng hình.
   */
  setGlobalFontScale(scale: number): void {
    if (!Number.isFinite(scale)) return;
    const clamped = Math.min(FONT_SCALE_MAX, Math.max(FONT_SCALE_MIN, scale));
    const ratio = clamped / this.fontScale;
    this.fontScale = clamped;
    if (ratio === 1) return;
    for (const entry of this.managed.values()) this.rescaleFontSize(entry, ratio);
    this.jxgBoard.fullUpdate();
  }

  /**
   * Load-file: CHỈ đặt default cho lần dựng lại record (records sắp được
   * clearAll + instantiate) — không đụng phần tử đang có trên board.
   */
  applyFontScaleDefault(scale: number): void {
    if (!Number.isFinite(scale)) return;
    this.fontScale = Math.min(FONT_SCALE_MAX, Math.max(FONT_SCALE_MIN, scale));
  }

  /** Đọc cỡ chữ HIỆU LỰC: điểm đọc từ nhãn con, text/measurement trực tiếp. */
  readFontSize(el: JXG.GeometryElement): number {
    const entry = this.managed.get(el.id);
    if (entry && NAMED_POINT_TYPES.includes(entry.record.elType)) {
      const label = (el as unknown as { label?: JXG.Text }).label;
      const v = label?.getAttribute('fontSize');
      if (typeof v === 'number') return v;
      return BASE_POINT_LABEL_FONT;
    }
    const v = el.getAttribute('fontSize');
    return typeof v === 'number' ? v : BASE_TEXT_FONT;
  }

  private rescaleFontSize(entry: ManagedElement, ratio: number): void {
    const elType = entry.record.elType;
    let target: JXG.GeometryElement;
    if (NAMED_POINT_TYPES.includes(elType)) {
      const label = (entry.element as unknown as { label?: JXG.Text }).label;
      if (!label) return;
      target = label;
    } else if (elType === 'text' || elType === 'measurement') {
      target = entry.element;
    } else {
      return;
    }
    const next = clampFontSize(this.readFontSize(entry.element) * ratio);
    target.setAttribute({ fontSize: next } as never);
    entry.record.params.style = {
      ...((entry.record.params.style as Record<string, unknown> | undefined) ?? {}),
      fontSize: next,
    };
    // GĐ13: cỡ chữ đổi → tspan cần đo lại độ rộng dòng (dx).
    if (elType === 'text') {
      syncMultilineText(
        entry.element as JXG.Text,
        String(entry.record.params.content ?? ''),
      );
    }
  }

  renameElement(element: JXG.GeometryElement, newName: string): boolean {
    const entry = this.managed.get(element.id);
    const oldName = element.name;
    const ok = oldName ? this.names.rename(oldName, newName) : this.names.takeSpecific(newName);
    if (!ok) return false;
    element.setAttribute({ name: newName } as never);
    if (entry) {
      entry.record.name = newName || undefined;
      if (oldName !== newName && this.recording) {
        this.history.push({ type: 'rename', uid: entry.uid, from: oldName, to: newName });
      }
    }
    return true;
  }

  /** Ghi nhận 1 lần kéo điểm/văn bản (pointer tool gọi lúc pointerup). */
  notifyMoved(element: JXG.GeometryElement, from: Vec2, to: Vec2): void {
    const entry = this.managed.get(element.id);
    if (!entry || !this.recording) return;
    this.syncMoved(entry, to);
    this.history.push({ type: 'move', uid: entry.uid, from: { ...from }, to: { ...to } });
  }

  private syncMoved(entry: ManagedElement, to: Vec2): void {
    if (!POSITIONED_TYPES.includes(entry.record.elType)) return;
    entry.record.params.x = to.x;
    entry.record.params.y = to.y;
  }

  createLengthMeasurement(segment: JXG.Line, opts?: CreateOpts): JXG.Text {
    const el = this.createEl<JXG.Text>(
      'text',
      [
        () => (segment.point1.X() + segment.point2.X()) / 2,
        () => (segment.point1.Y() + segment.point2.Y()) / 2,
        () => formatNumber(segment.point1.Dist(segment.point2)),
      ],
      this.attrs(opts, {
        ...MEASUREMENT_ATTRS,
        fontSize: this.scaledFont(BASE_MEASUREMENT_FONT),
        anchorY: 'bottom',
      }),
    );
    return this.manage(
      el,
      'measurement',
      'text',
      [segment.id],
      { kind: 'length' },
      opts?.reuse,
    ) as JXG.Text;
  }

  createAngleMeasurement(
    armStart: JXG.Point,
    vertex: JXG.Point,
    armEnd: JXG.Point,
    angle: JXG.Angle,
    opts?: CreateOpts,
  ): JXG.Text {
    const radius = 0.7;
    const el = this.createEl<JXG.Text>(
      'text',
      [
        () => vertex.X() + angleBisectorDir(armStart, vertex, armEnd).x * radius,
        () => vertex.Y() + angleBisectorDir(armStart, vertex, armEnd).y * radius,
        () => `${formatNumber((angle.Value() * 180) / Math.PI, 1)}°`,
      ],
      this.attrs(opts, {
        ...MEASUREMENT_ATTRS,
        fontSize: this.scaledFont(BASE_MEASUREMENT_FONT),
      }),
    );
    return this.manage(
      el,
      'measurement',
      'text',
      [angle.id],
      { kind: 'angle', armUids: [armStart.id, vertex.id, armEnd.id] },
      opts?.reuse,
    ) as JXG.Text;
  }

  createTickMark(segment: JXG.Line, count: 1 | 2 | 3, opts?: CreateOpts): JXG.Curve {
    const el = this.createEl<JXG.Curve>(
      'curve',
      [[0], [0]],
      this.attrs(opts, {
        strokeColor: THEME.ink,
        strokeWidth: 1.5,
        highlight: false,
        fixed: true,
      }),
    );
    el.updateDataArray = function (this: JXG.Curve) {
      const { x, y } = tickMarkGeometry(segment, count);
      this.dataX = x;
      this.dataY = y;
    };
    return this.manage(el, 'tickmark', 'curve', [segment.id], { count }, opts?.reuse) as JXG.Curve;
  }

  /**
   * GĐ12: nét vẽ tự do — curve tĩnh đi qua danh sách điểm đã lấy mẫu.
   * Record tự chứa (`parentIds: []`, `params.pts` mảng phẳng x0,y0,x1,y1,…)
   * nên replay/load không phụ thuộc phần tử nào khác. Nét quá ngắn (<2 điểm
   * khác nhau) không tạo — caller lọc trước.
   */
  createStroke(pts: readonly Vec2[], opts?: CreateOpts): JXG.Curve {
    const el = this.createEl<JXG.Curve>(
      'curve',
      [pts.map((p) => p.x), pts.map((p) => p.y)],
      this.attrs(opts, {
        ...CURVE_ATTRS,
        name: '',
        withLabel: false,
        highlight: false,
        fixed: !this.interactive,
      }),
    );
    return this.manage(
      el,
      'stroke',
      'stroke',
      [],
      { pts: pts.map((p) => [p.x, p.y]).flat() },
      opts?.reuse,
    ) as JXG.Curve;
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
    // 1 lần remove (dù cascade nhiều phần tử) = 1 đơn vị undo
    this.history.beginBatch();
    try {
      const cascade = this.collectDescendants(element);
      for (const el of [element, ...cascade]) {
        const entry = this.managed.get(el.id);
        if (!entry) continue;
        if (NAMED_POINT_TYPES.includes(entry.record.elType)) {
          if (entry.element.name) this.names.release(entry.element.name);
        }
        this.managed.delete(el.id);
        if (this.recording) this.history.push({ type: 'remove', uid: entry.uid });
        this.removedListeners.forEach((l) => l(el.id));
      }
      this.jxgBoard.removeObject([element, ...cascade]);
    } finally {
      this.history.endBatch();
    }
  }

  /** Xóa sạch mọi phần tử managed + ghost, reset pool tên — dùng trước rebuild/load. */
  clearAll(): void {
    const entries = [...this.managed.values()];
    const ghosts = [...this.ghosts];
    this.managed.clear();
    this.ghosts.clear();
    this.names.reset();
    if (entries.length + ghosts.length > 0) {
      this.jxgBoard.removeObject([...entries.map((e) => e.element), ...ghosts]);
    }
    entries.forEach((e) => this.removedListeners.forEach((l) => l(e.uid)));
  }

  /**
   * Dựng lại phần tử từ record — dùng chung cho replay undo/redo và load file.
   * Làm việc trên BẢN SAO của record: bản trong op phải nguyên vẹn vì sau này
   * move/rename/style sẽ mutate record của phần tử được quản lý (managed).
   * Sau khi dựng xong áp lại params.style (style đổi sau tạo phải sống sót).
   */
  instantiate(record: CreationRecord): JXG.GeometryElement {
    const working = JSON.parse(JSON.stringify(record)) as CreationRecord;
    const el = this.buildByType(working);
    const style = working.params.style;
    if (el && style && typeof style === 'object') {
      this.applyStylePatch(el, JSON.parse(JSON.stringify(style)) as Record<string, unknown>);
    }
    return el;
  }

  private buildByType(record: CreationRecord): JXG.GeometryElement {
    const p = record.params;
    const o: CreateOpts = { uid: record.uid, name: record.name, reuse: record };
    const pid = (i: number): string => record.parentIds[i];
    const parent = (i: number): JXG.GeometryElement => {
      const el = this.getElementById(pid(i));
      if (!el) throw new Error(`Không tìm thấy phần tử cha ${pid(i)} của ${record.uid}`);
      return el;
    };
    const point = (i: number): JXG.Point => parent(i) as JXG.Point;
    const line = (i: number): JXG.Line => parent(i) as JXG.Line;
    const num = (key: string, fallback = 0): number =>
      typeof p[key] === 'number' ? (p[key] as number) : fallback;

    switch (record.elType) {
      case 'point':
        return this.createFreePoint(num('x'), num('y'), o);
      case 'glider':
        return this.createGlider(num('x'), num('y'), parent(0), o);
      case 'intersection':
        if (p.role === 'altitude-foot') {
          return this.buildAltitudeFoot(point(0), line(1), o);
        }
        return this.createIntersection(parent(0), parent(1), num('index'), o);
      case 'segment':
        if (p.role === 'altitude') {
          return this.buildAltitudeSegment(point(0), point(1), o);
        }
        return this.createSegment(point(0), point(1), o);
      case 'line':
        return this.createLine(point(0), point(1), o);
      case 'ray':
        return this.createRay(point(0), point(1), o);
      case 'circle':
        return record.jxgType === 'circumcircle'
          ? this.createCircumcircle(point(0), point(1), point(2), o)
          : this.createCircleCenterPoint(point(0), point(1), o);
      case 'arc':
        return this.createArcThroughPoints(point(0), point(1), point(2), o);
      case 'polygon':
        return this.createPolygon(record.parentIds.map((_, i) => point(i)), o);
      case 'angle':
        if (p.role === 'right-angle') {
          return this.createRightAngleMark(point(0), point(1), point(2), o);
        }
        return this.createAngle(point(0), point(1), point(2), o);
      case 'text':
        return this.createText(num('x'), num('y'), String(p.content ?? ''), o);
      case 'midpoint':
        return this.createMidpoint(point(0), point(1), o);
      case 'perpbisector': {
        if (typeof p.midpointUid !== 'string') {
          throw new Error(`Record perpbisector ${record.uid} thiếu midpointUid`);
        }
        const mid = this.getElementById(p.midpointUid);
        if (!mid) throw new Error(`Không tìm thấy trung điểm ${String(p.midpointUid)}`);
        return this.buildPerpBisectorLine(point(0), point(1), mid as JXG.Point, o);
      }
      case 'perpendicular':
        return this.createPerpendicular(line(0), point(1), o);
      case 'parallel':
        return this.createParallel(line(0), point(1), o);
      case 'bisector':
        return this.createAngleBisector(point(0), point(1), point(2), o);
      case 'tangent':
        return record.jxgType === 'tangentto'
          ? this.buildTangentToCircle(parent(0) as JXG.Circle, point(1), num('index'), o)
          : this.buildTangentOnCircle(point(1), parent(0) as JXG.Circle, o);
      case 'measurement': {
        if (p.kind === 'length') {
          return this.createLengthMeasurement(line(0), o);
        }
        const arms = Array.isArray(p.armUids) ? (p.armUids as string[]) : [];
        const angle = parent(0) as JXG.Angle;
        return this.createAngleMeasurement(
          this.requiredPoint(arms[0]),
          this.requiredPoint(arms[1]),
          this.requiredPoint(arms[2]),
          angle,
          o,
        );
      }
      case 'tickmark': {
        const count = typeof p.count === 'number' ? p.count : 1;
        return this.createTickMark(line(0), (count === 2 || count === 3 ? count : 1) as 1 | 2 | 3, o);
      }
      case 'stroke': {
        const flat = Array.isArray(p.pts) ? (p.pts as unknown[]) : [];
        const pts: Vec2[] = [];
        for (let i = 0; i + 1 < flat.length; i += 2) {
          const x = Number(flat[i]);
          const y = Number(flat[i + 1]);
          if (Number.isFinite(x) && Number.isFinite(y)) pts.push({ x, y });
        }
        return this.createStroke(pts, o);
      }
      default:
        throw new Error(`Không biết dựng lại elType ${record.elType}`);
    }
  }

  /** Dựng lại toàn bộ hình theo lịch sử tới cursor hiện tại (undo/redo). */
  rebuildFromHistory(history: HistoryManager): void {
    this.setLogging(false);
    try {
      this.clearAll();
      for (const op of history.appliedOps()) this.applyOp(op);
      this.jxgBoard.update();
    } finally {
      this.setLogging(true);
    }
  }

  /** Thay hình hiện tại bằng danh sách record (load file) — history do caller reset. */
  restoreRecords(records: readonly CreationRecord[]): void {
    this.setLogging(false);
    try {
      this.clearAll();
      for (const record of records) this.instantiate(record);
      this.jxgBoard.update();
    } finally {
      this.setLogging(true);
    }
  }

  private applyOp(op: HistoryOp): void {
    switch (op.type) {
      case 'create':
        this.instantiate(op.record);
        break;
      case 'remove': {
        const el = this.getElementById(op.uid);
        if (el) this.remove(el);
        break;
      }
      case 'move': {
        const entry = this.managed.get(op.uid);
        if (!entry) break;
        (entry.element as JXG.Point).setPosition(JXG.COORDS_BY_USER, [op.to.x, op.to.y]);
        this.syncMoved(entry, op.to);
        break;
      }
      case 'style': {
        const el = this.getElementById(op.uid);
        if (el) this.setStyle(el, op.style);
        break;
      }
      case 'rename': {
        const entry = this.managed.get(op.uid);
        if (entry) this.applyRename(entry, op.to);
        break;
      }
      case 'content': {
        const el = this.getElementById(op.uid);
        const entry = el ? this.managed.get(op.uid) : undefined;
        if (el && entry) {
          (el as JXG.Text).setText(op.to);
          syncMultilineText(el as JXG.Text, op.to);
          entry.record.params.content = op.to;
        }
        break;
      }
    }
  }

  private applyRename(entry: ManagedElement, to: string): void {
    const current = entry.element.name;
    if (current === to) return;
    if (current) this.names.rename(current, to);
    else this.names.takeSpecific(to);
    entry.element.setAttribute({ name: to } as never);
    entry.record.name = to || undefined;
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

  private requiredPoint(uid: string | undefined): JXG.Point {
    const el = uid !== undefined ? this.getElementById(uid) : undefined;
    if (!el) throw new Error(`Không tìm thấy điểm ${String(uid)}`);
    return el as JXG.Point;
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
    reuse?: CreationRecord,
  ): JXG.GeometryElement {
    const record: CreationRecord =
      reuse ?? { uid: element.id, elType, jxgType, parentIds, params };
    record.uid = element.id;
    record.name = element.name || undefined;
    this.managed.set(record.uid, { uid: record.uid, element, record });
    const entry = this.managed.get(record.uid)!;
    if (this.recording) {
      // Clone sâu: record của managed sẽ bị mutate về sau (move/rename/style),
      // op trong history phải là snapshot độc lập để replay trung dung.
      this.history.push({
        type: 'create',
        record: JSON.parse(JSON.stringify(record)) as CreationRecord,
      });
    }
    this.createdListeners.forEach((l) => l(entry));
    return element;
  }
}

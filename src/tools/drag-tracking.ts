import type JXG from 'jsxgraph';
import type { Vec2 } from '../geometry/math';
import type { GeoBoard } from '../engine/board';
import type { GeometryFactory } from '../engine/factory';
import type { SmartPicker } from './picker';

/** elType kéo được bằng native JSXGraph drag — trùng POSITIONED_TYPES của factory. */
const DRAGGABLE_TYPES = ['point', 'glider', 'text'];
const EPS = 1e-9;

export interface DragTrackingHost {
  board: GeoBoard;
  factory: GeometryFactory;
  picker: SmartPicker;
  isPointerActive(): boolean;
}

/**
 * Ghi op move khi user kéo điểm/văn bản ở tool Chọn:
 * pointerdown trên phần tử managed draggable → snapshot vị trí,
 * pointerup → so sánh → factory.notifyMoved() (history tự coalesce
 * chuỗi move cùng uid thành 1 op).
 */
export const installDragTracking = (canvasEl: HTMLElement, host: DragTrackingHost): void => {
  let grabbed: { el: JXG.GeometryElement; uid: string; from: Vec2 } | undefined;

  const posOf = (el: JXG.GeometryElement): Vec2 => {
    const p = el as unknown as { X(): number; Y(): number };
    return { x: p.X(), y: p.Y() };
  };

  const samePos = (a: Vec2, b: Vec2): boolean =>
    Math.abs(a.x - b.x) <= EPS && Math.abs(a.y - b.y) <= EPS;

  canvasEl.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || !host.isPointerActive()) return;
    const target = host.picker.pick(host.board.pointerWorldPosition(e));
    const hit = target.point ?? target.object;
    if (!hit) return;
    const m = host.factory.findManaged(hit);
    if (!m || !DRAGGABLE_TYPES.includes(m.record.elType)) return;
    grabbed = { el: hit, uid: m.uid, from: posOf(hit) };
  });

  window.addEventListener('pointerup', () => {
    if (!grabbed) return;
    const g = grabbed;
    grabbed = undefined;
    // board có thể đã rebuild giữa chừng (undo khi còn giữ chuột) — bỏ qua khi stale
    if (host.factory.getElementById(g.uid) !== g.el) return;
    const to = posOf(g.el);
    if (!samePos(g.from, to)) host.factory.notifyMoved(g.el, g.from, to);
  });

  window.addEventListener('pointercancel', () => {
    grabbed = undefined;
  });
};

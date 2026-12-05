import type JXG from 'jsxgraph';
import type { Vec2 } from '../geometry/math';
import type { GeoBoard } from '../engine/board';
import type { GeometryFactory } from '../engine/factory';
import type { SmartPicker, PickTarget } from './picker';
import type { PreviewPool } from './preview';
import type { SelectionManager } from './pointer-tool';
import type { TextEditorUI } from '../ui/text-editor';
import { sideIfPolygon } from './construct/shared';

export interface ToolHost {
  board: GeoBoard;
  factory: GeometryFactory;
  picker: SmartPicker;
  preview: PreviewPool;
  selection: SelectionManager;
  /** GĐ11: editor chữ nổi trên canvas — TextTool mở khi click, main.ts mở khi double-click. */
  textEditor: TextEditorUI;
  setStatus(message: string): void;
}

export interface PressModifiers {
  shift: boolean;
}

/**
 * Tool = state machine nhiều bước. Mỗi bước có hint riêng trên status bar;
 * preview được vẽ qua PreviewPool; Esc reset về bước đầu.
 */
export abstract class BaseTool {
  protected stepIndex = 0;

  constructor(protected readonly host: ToolHost) {}

  abstract readonly id: string;
  abstract readonly icon: string;
  abstract readonly title: string;
  abstract readonly shortcut: string;

  get steps(): string[] {
    return [this.title];
  }

  get currentHint(): string {
    return this.steps[Math.min(this.stepIndex, this.steps.length - 1)] ?? '';
  }

  activate(): void {
    this.stepIndex = 0;
    this.host.setStatus(this.currentHint);
  }

  deactivate(): void {
    this.cancel();
  }

  /** Hủy thao tác đang dở (Esc) — xóa preview, về bước đầu */
  cancel(): void {
    this.reset();
  }

  onPress(_target: PickTarget, _modifiers: PressModifiers): void {}

  onMove(_target: PickTarget): void {}

  /**
   * GĐ12: nhả chuột sau khi kéo (pen chốt nét tự do). `pos` = tọa độ thế giới
   * lúc nhả; `null` = thao tác bị ngắt giữa chừng (pointercancel / mất capture).
   */
  onRelease(_pos: Vec2 | null): void {}

  onDoubleClick(): void {}

  onKey(_key: string): void {}
  protected advanceStep(): void {
    this.stepIndex = Math.min(this.stepIndex + 1, this.steps.length - 1);
    this.host.setStatus(this.currentHint);
  }

  protected resetStep(): void {
    this.stepIndex = 0;
    this.host.setStatus(this.currentHint);
  }

  protected reset(): void {
    this.host.preview.clear();
    this.resetStep();
  }
}

/** Quyết định điểm nào sẽ dùng khi user click: điểm có sẵn / glider / giao điểm / điểm mới */
export const acquirePoint = (host: ToolHost, target: PickTarget): JXG.Point => {
  if (target.point) return target.point;
  if (target.intersection) {
    return createIntersectionNear(
      host,
      target.intersection.a,
      target.intersection.b,
      target.pos,
    );
  }
  if (target.object) {
    return host.factory.createGlider(target.pos.x, target.pos.y, target.object);
  }
  return host.factory.createFreePoint(target.pos.x, target.pos.y);
};

/**
 * Tạo giao điểm của a, b gần `desiredPos` nhất (chọn đúng nghiệm khi có 2).
 */
export const createIntersectionNear = (
  host: ToolHost,
  a: JXG.GeometryElement,
  b: JXG.GeometryElement,
  desiredPos: { x: number; y: number },
): JXG.Point => {
  // Giao với CẠNH đa giác → giao với đoạn thẳng thật của cạnh đó (JSXGraph
  // không có giao đa giác chuẩn; TikZ cũng chỉ dựng được tkzInterLL/LC).
  a = sideIfPolygon(host, a, desiredPos);
  b = sideIfPolygon(host, b, desiredPos);
  if (!hasAlternative(a, b)) return host.factory.createIntersection(a, b, 0);

  // JSXGraph đánh chỉ mục 2 nghiệm theo thứ tự nội bộ → thăm dò cả 2 bằng điểm
  // tạm ẨN, không qua factory (không ghi lịch sử undo), rồi tạo đúng 1 lần.
  // (Cách cũ: tạo k=0, sai thì xóa + tạo k=1 với ngưỡng 0.5 đơn vị — vừa chọn
  // nhầm khi 2 nghiệm gần nhau, vừa để lại bước undo thừa.)
  const board = host.factory.jxgBoard;
  const distOf = (k: number): number => {
    const probe = board.create('intersection', [a, b, k], { visible: false, withLabel: false }) as JXG.Point;
    const d = Math.hypot(probe.X() - desiredPos.x, probe.Y() - desiredPos.y);
    board.removeObject(probe);
    return Number.isFinite(d) ? d : Infinity;
  };
  const best = distOf(1) < distOf(0) ? 1 : 0;
  return host.factory.createIntersection(a, b, best);
};

const hasAlternative = (a: JXG.GeometryElement, b: JXG.GeometryElement): boolean => {
  const kinds = [a.elType ?? '', b.elType ?? ''];
  const isCircleLike = (t: string): boolean => t === 'circle' || t.includes('arc');
  return isCircleLike(kinds[0]) || isCircleLike(kinds[1]);
};

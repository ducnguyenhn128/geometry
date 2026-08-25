import type JXG from 'jsxgraph';
import type { Vec2 } from '../geometry/math';
import type { GeoBoard } from '../engine/board';
import type { GeometryFactory } from '../engine/factory';
import type { SmartPicker, PickTarget } from './picker';
import type { PreviewPool } from './preview';
import type { SelectionManager } from './pointer-tool';
import type { TextEditorUI } from '../ui/text-editor';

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
 * JSXGraph đánh chỉ mục các nghiệm intersection theo thứ tự nội bộ không
 * khớp với tính toán của ta → tạo k=0, kiểm tra vị trí, sai thì đổi sang k=1.
 */
export const createIntersectionNear = (
  host: ToolHost,
  a: JXG.GeometryElement,
  b: JXG.GeometryElement,
  desiredPos: { x: number; y: number },
): JXG.Point => {
  const near = (p: JXG.Point): number =>
    Math.hypot(p.X() - desiredPos.x, p.Y() - desiredPos.y);

  const first = host.factory.createIntersection(a, b, 0);
  if (near(first) < 0.5 || !hasAlternative(a, b)) return first;

  const firstDist = near(first);
  host.factory.remove(first);
  const second = host.factory.createIntersection(a, b, 1);
  if (firstDist <= near(second)) {
    host.factory.remove(second);
    return host.factory.createIntersection(a, b, 0);
  }
  return second;
};

const hasAlternative = (a: JXG.GeometryElement, b: JXG.GeometryElement): boolean => {
  const kinds = [a.elType ?? '', b.elType ?? ''];
  const isCircleLike = (t: string): boolean => t === 'circle' || t.includes('arc');
  return isCircleLike(kinds[0]) || isCircleLike(kinds[1]);
};

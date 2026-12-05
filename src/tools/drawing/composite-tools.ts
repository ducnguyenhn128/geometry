import type JXG from 'jsxgraph';
import { BaseTool, acquirePoint } from '../base-tool';
import type { PickTarget } from '../picker';

export class PolygonTool extends BaseTool {
  readonly id = 'polygon';
  readonly icon = 'fa-draw-polygon';
  readonly title = 'Đa giác';
  readonly shortcut = 'g';

  private pts: JXG.Point[] = [];

  get steps(): string[] {
    const n = this.pts.length;
    if (n === 0) return ['Đa giác — click đỉnh thứ nhất'];
    return [
      `Click tiếp các đỉnh (${n} đỉnh) — Enter/double-click để đóng, Esc để hủy`,
    ];
  }

  onPress(target: PickTarget): void {
    const p = acquirePoint(this.host, target);
    // Click lại đỉnh đầu = khép đa giác (trước đây đỉnh bị lặp: Polygon(A,B,C,A)).
    if (p === this.pts[0] && this.pts.length >= 3) {
      this.finish();
      return;
    }
    if (this.pts.includes(p)) return;
    this.pts.push(p);
    this.host.setStatus(this.currentHint);
  }

  onMove(target: PickTarget): void {
    if (this.pts.length > 0) {
      const fixed = this.pts.map((p) => ({ x: p.X(), y: p.Y() }));
      this.host.preview.showPolygon(fixed, target.pos);
    }
  }

  onDoubleClick(): void {
    this.finish();
  }

  onKey(key: string): void {
    if (key === 'Enter') this.finish();
  }

  private finish(): void {
    if (this.pts.length >= 3) {
      this.host.factory.createPolygon([...this.pts]);
      this.reset();
    }
  }

  protected reset(): void {
    this.pts = [];
    super.reset();
  }
}

export class AngleTool extends BaseTool {
  readonly id = 'angle';
  readonly icon = 'fa-angle-left';
  readonly title = 'Góc (cánh–đỉnh–cánh)';
  readonly shortcut = 'n';

  private armStart?: JXG.Point;
  private vertex?: JXG.Point;

  get steps(): string[] {
    return [
      `${this.title} — click điểm trên cánh thứ nhất`,
      'Click ĐỈNH góc',
      'Click điểm trên cánh thứ hai',
    ];
  }

  onPress(target: PickTarget): void {
    if (this.stepIndex === 0) {
      this.armStart = acquirePoint(this.host, target);
      this.advanceStep();
      return;
    }
    if (this.stepIndex === 1) {
      this.vertex = acquirePoint(this.host, target);
      if (this.vertex !== this.armStart) {
        this.advanceStep();
      }
      return;
    }
    const end = acquirePoint(this.host, target);
    if (end !== this.vertex && end !== this.armStart) {
      this.host.factory.createAngle(this.armStart!, this.vertex!, end);
    }
    this.reset();
  }

  onMove(target: PickTarget): void {
    if (this.stepIndex >= 2 && this.vertex) {
      this.host.preview.showAngle(
        pointOf(this.armStart, target.pos),
        pointOf(this.vertex, target.pos),
        target.pos,
      );
    } else if (this.stepIndex === 1 && this.armStart) {
      this.host.preview.showSegment(pointOf(this.armStart, target.pos), target.pos);
    }
  }

  protected reset(): void {
    this.armStart = undefined;
    this.vertex = undefined;
    super.reset();
  }
}

const pointOf = (p: JXG.Point | undefined, fallback: { x: number; y: number }) =>
  p ? { x: p.X(), y: p.Y() } : fallback;

export class TextTool extends BaseTool {
  readonly id = 'text';
  readonly icon = 'fa-font';
  readonly title = 'Văn bản';
  readonly shortcut = 't';

  get steps(): string[] {
    return [
      'Văn bản — click vị trí cần viết chữ (gõ tắt: tg △ · dd ∽ · goc ∠ · vg ⊥ · ss ∥ · do °)',
    ];
  }

  onPress(target: PickTarget): void {
    this.host.textEditor.openNew(target.pos, {
      onCommit: ({ content, fontSizePx }) => {
        this.host.factory.createText(target.pos.x, target.pos.y, content, { fontSizePx });
        this.host.setStatus('Đã thêm văn bản — click tiếp để viết chữ khác');
      },
    });
  }

  /** Đổi tool / Esc khi editor đang mở → đóng KHÔNG commit. */
  cancel(): void {
    this.host.textEditor.close();
    super.cancel();
  }
}

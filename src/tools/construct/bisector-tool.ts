import type JXG from 'jsxgraph';
import { BaseTool, acquirePoint } from '../base-tool';
import type { PickTarget } from '../picker';
import { isCollinear } from '../../geometry/math';

const pos = (p: JXG.Point) => ({ x: p.X(), y: p.Y() });

export class BisectorTool extends BaseTool {
  readonly id = 'bisector';
  readonly icon = 'fa-arrows-split-up-and-left';
  readonly title = 'Phân giác';
  readonly shortcut = 'f';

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
      if (this.vertex !== this.armStart) this.advanceStep();
      return;
    }
    const end = acquirePoint(this.host, target);
    let collinearError = false;
    if (end !== this.vertex && end !== this.armStart) {
      if (isCollinear(pos(this.armStart!), pos(this.vertex!), pos(end))) {
        collinearError = true;
      } else {
        this.host.factory.createAngleBisector(this.armStart!, this.vertex!, end);
      }
    }
    this.reset();
    // reset() đè status bằng hint → lỗi thân thiện phải ghi SAU reset
    if (collinearError) this.host.setStatus('3 điểm thẳng hàng — không tạo được phân giác');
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

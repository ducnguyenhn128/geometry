import type JXG from 'jsxgraph';
import { BaseTool, acquirePoint } from '../base-tool';
import type { PickTarget } from '../picker';
import { lineLikeOf } from './shared';

/** Khuôn chung cho tool nhận đoạn thẳng, hoặc 2 điểm. */
abstract class PointPairTool extends BaseTool {
  protected first?: JXG.Point;

  get steps(): string[] {
    return [`${this.title} — click đoạn, hoặc điểm thứ nhất`, 'Click điểm thứ hai'];
  }

  onPress(target: PickTarget): void {
    if (this.stepIndex === 0) {
      const seg = lineLikeOf(target);
      if (seg) {
        this.create(seg.point1, seg.point2);
        this.reset();
        return;
      }
      this.first = acquirePoint(this.host, target);
      this.advanceStep();
      return;
    }
    const second = acquirePoint(this.host, target);
    if (second !== this.first) this.create(this.first!, second);
    this.reset();
  }

  onMove(target: PickTarget): void {
    if (this.stepIndex === 1 && this.first) {
      this.host.preview.showSegment({ x: this.first.X(), y: this.first.Y() }, target.pos);
    }
  }

  protected reset(): void {
    this.first = undefined;
    super.reset();
  }

  protected abstract create(a: JXG.Point, b: JXG.Point): void;
}

export class MidpointTool extends PointPairTool {
  readonly id = 'midpoint';
  readonly icon = 'fa-circle-dot';
  readonly title = 'Trung điểm';
  readonly shortcut = 'm';

  protected create(a: JXG.Point, b: JXG.Point): void {
    this.host.factory.createMidpoint(a, b);
  }
}

export class PerpBisectorTool extends PointPairTool {
  readonly id = 'perpbisector';
  readonly icon = 'fa-arrows-turn-right';
  readonly title = 'Đường trung trực';
  readonly shortcut = 'b';

  protected create(a: JXG.Point, b: JXG.Point): void {
    this.host.factory.createPerpBisector(a, b);
  }
}

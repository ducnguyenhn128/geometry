import type JXG from 'jsxgraph';
import { BaseTool, acquirePoint } from '../base-tool';
import type { ToolHost } from '../base-tool';
import type { PickTarget } from '../picker';

/** Khuôn chung cho các tool 2 bước: đoạn thẳng / đường thẳng / tia */
export abstract class TwoPointTool extends BaseTool {
  protected first?: JXG.Point;

  constructor(host: ToolHost) {
    super(host);
  }

  get steps(): string[] {
    return [`${this.title} — click điểm thứ nhất`, 'Click điểm thứ hai'];
  }

  onPress(target: PickTarget): void {
    if (this.stepIndex === 0) {
      this.first = acquirePoint(this.host, target);
      this.advanceStep();
      return;
    }
    const second = acquirePoint(this.host, target);
    if (second !== this.first) {
      this.create(this.first!, second);
    }
    this.reset();
  }

  onMove(target: PickTarget): void {
    if (this.stepIndex === 1 && this.first) {
      this.host.preview.showSegment(
        { x: this.first.X(), y: this.first.Y() },
        target.pos,
      );
    }
  }

  protected reset(): void {
    this.first = undefined;
    super.reset();
  }

  protected abstract create(p1: JXG.Point, p2: JXG.Point): void;
}

export class SegmentTool extends TwoPointTool {
  readonly id = 'segment';
  readonly icon = 'fa-minus';
  readonly title = 'Đoạn thẳng';
  readonly shortcut = 's';

  protected create(p1: JXG.Point, p2: JXG.Point): void {
    this.host.factory.createSegment(p1, p2);
  }
}

export class LineTool extends TwoPointTool {
  readonly id = 'line';
  readonly icon = 'fa-grip-lines';
  readonly title = 'Đường thẳng';
  readonly shortcut = 'l';

  protected create(p1: JXG.Point, p2: JXG.Point): void {
    this.host.factory.createLine(p1, p2);
  }
}

export class RayTool extends TwoPointTool {
  readonly id = 'ray';
  readonly icon = 'fa-arrow-right-long';
  readonly title = 'Tia';
  readonly shortcut = 'r';

  protected create(p1: JXG.Point, p2: JXG.Point): void {
    this.host.factory.createRay(p1, p2);
  }
}

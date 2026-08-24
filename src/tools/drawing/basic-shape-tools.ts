import type JXG from 'jsxgraph';
import { BaseTool, acquirePoint } from '../base-tool';
import type { PickTarget } from '../picker';
import { circumcircleOf } from '../../geometry/math';

export class PointTool extends BaseTool {
  readonly id = 'point';
  readonly icon = 'fa-circle-dot';
  readonly title = 'Điểm';
  readonly shortcut = 'p';

  onPress(target: PickTarget): void {
    acquirePoint(this.host, target);
  }

  onMove(target: PickTarget): void {
    if (target.intersection) {
      this.host.preview.showSnapMarker(target.intersection.pos, true);
    } else if (target.point) {
      this.host.preview.showSnapMarker({
        x: target.point.X(),
        y: target.point.Y(),
      });
    } else if (target.object) {
      this.host.preview.showSnapMarker(target.pos);
    } else {
      this.host.preview.hideSnapMarker();
    }
  }
}

export class CircleTool extends BaseTool {
  readonly id = 'circle';
  readonly icon = 'fa-circle-notch';
  readonly title = 'Đường tròn (tâm–điểm)';
  readonly shortcut = 'c';

  private center?: JXG.Point;

  get steps(): string[] {
    return [`${this.title} — click tâm`, 'Click điểm trên đường tròn'];
  }

  onPress(target: PickTarget): void {
    if (this.stepIndex === 0) {
      this.center = acquirePoint(this.host, target);
      this.advanceStep();
      return;
    }
    const boundary = acquirePoint(this.host, target);
    this.host.factory.createCircleCenterPoint(this.center!, boundary);
    this.reset();
  }

  onMove(target: PickTarget): void {
    if (this.stepIndex === 1 && this.center) {
      this.host.preview.showCircle(
        { x: this.center.X(), y: this.center.Y() },
        target.pos,
      );
    }
  }

  protected reset(): void {
    this.center = undefined;
    super.reset();
  }
}

export class Circle3PTool extends BaseTool {
  readonly id = 'circle3p';
  readonly icon = 'fa-circle';
  readonly title = 'Đường tròn qua 3 điểm';
  readonly shortcut = 'o';

  private pts: JXG.Point[] = [];

  get steps(): string[] {
    return [
      `${this.title} — click điểm thứ nhất`,
      'Click điểm thứ hai',
      'Click điểm thứ ba',
    ];
  }

  onPress(target: PickTarget): void {
    this.pts.push(acquirePoint(this.host, target));
    if (this.pts.length < 3) {
      this.advanceStep();
      return;
    }
    const [a, b, c] = this.pts;
    const ok = circumcircleOf(pos(a), pos(b), pos(c));
    if (ok) {
      this.host.factory.createCircumcircle(a, b, c);
    }
    this.reset();
    // reset() đè status bằng hint → lỗi thân thiện phải ghi SAU reset
    if (!ok) this.host.setStatus('3 điểm thẳng hàng — không tạo được đường tròn');
  }

  onMove(target: PickTarget): void {
    const fixed = this.pts.map((p) => pos(p));
    if (fixed.length === 1) {
      this.host.preview.showSegment(fixed[0], target.pos);
    } else if (fixed.length === 2) {
      this.host.preview.showArc3(fixed[0], fixed[1], target.pos);
    }
  }

  protected reset(): void {
    this.pts = [];
    super.reset();
  }
}

export class ArcTool extends BaseTool {
  readonly id = 'arc';
  readonly icon = 'fa-archway';
  readonly title = 'Cung tròn (đầu–giữa–cuối)';
  readonly shortcut = 'a';

  private pts: JXG.Point[] = [];

  get steps(): string[] {
    return [
      `${this.title} — click điểm đầu`,
      'Click điểm giữa cung',
      'Click điểm cuối',
    ];
  }

  onPress(target: PickTarget): void {
    this.pts.push(acquirePoint(this.host, target));
    if (this.pts.length < 3) {
      this.advanceStep();
      return;
    }
    const [s, t, e] = this.pts;
    const ok = circumcircleOf(pos(s), pos(t), pos(e));
    if (ok) {
      this.host.factory.createArcThroughPoints(s, t, e);
    }
    this.reset();
    // reset() đè status bằng hint → lỗi thân thiện phải ghi SAU reset
    if (!ok) this.host.setStatus('3 điểm thẳng hàng — không tạo được cung');
  }

  onMove(target: PickTarget): void {
    const fixed = this.pts.map((p) => pos(p));
    if (fixed.length === 1) {
      this.host.preview.showSegment(fixed[0], target.pos);
    } else if (fixed.length === 2) {
      this.host.preview.showArc3(fixed[0], fixed[1], target.pos);
    }
  }

  protected reset(): void {
    this.pts = [];
    super.reset();
  }
}

const pos = (p: JXG.Point) => ({ x: p.X(), y: p.Y() });

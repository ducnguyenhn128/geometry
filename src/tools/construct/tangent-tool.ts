import type JXG from 'jsxgraph';
import { BaseTool, acquirePoint } from '../base-tool';
import type { PickTarget } from '../picker';
import { circleOf } from './shared';

export class TangentTool extends BaseTool {
  readonly id = 'tangent';
  readonly icon = 'fa-hand-point-right';
  readonly title = 'Tiếp tuyến';
  readonly shortcut = 'k';

  private circle?: JXG.Circle;
  private point?: JXG.Point;

  get steps(): string[] {
    if (this.circle) return [`${this.title} — click đường tròn (hoặc điểm)`, 'Click điểm'];
    if (this.point) return [`${this.title} — click đường tròn (hoặc điểm)`, 'Click đường tròn'];
    return [`${this.title} — click đường tròn, hoặc điểm`];
  }

  onPress(target: PickTarget): void {
    if (this.stepIndex === 0) {
      const circle = circleOf(target);
      if (circle) this.circle = circle;
      else this.point = acquirePoint(this.host, target);
      this.advanceStep();
      return;
    }
    if (this.circle) {
      this.point = acquirePoint(this.host, target);
    } else {
      const circle = circleOf(target);
      if (!circle) {
        this.host.setStatus('Cần chọn một đường tròn');
        return;
      }
      this.circle = circle;
    }
    const result = this.host.factory.createTangents(this.circle!, this.point!);
    this.reset();
    // reset() đè status bằng hint → lỗi thân thiện phải ghi SAU reset
    if ('error' in result) this.host.setStatus(result.error);
  }

  protected reset(): void {
    this.circle = undefined;
    this.point = undefined;
    super.reset();
  }
}

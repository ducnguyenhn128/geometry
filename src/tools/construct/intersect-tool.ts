import type JXG from 'jsxgraph';
import { BaseTool, createIntersectionNear } from '../base-tool';
import type { PickTarget } from '../picker';
import { hasRealIntersection } from './shared';

export class IntersectTool extends BaseTool {
  readonly id = 'intersect';
  readonly icon = 'fa-circle-plus';
  readonly title = 'Giao điểm';
  readonly shortcut = 'i';

  private first?: JXG.GeometryElement;

  get steps(): string[] {
    return [`${this.title} — click đối tượng thứ nhất`, 'Click đối tượng thứ hai'];
  }

  onPress(target: PickTarget): void {
    const obj = target.object;
    if (!obj) {
      this.host.setStatus('Cần chọn một đường/đường tròn/cung/đa giác');
      return;
    }
    if (this.stepIndex === 0) {
      this.first = obj;
      this.advanceStep();
      return;
    }
    if (obj !== this.first) {
      if (hasRealIntersection(this.host, this.first!, obj)) {
        createIntersectionNear(this.host, this.first!, obj, target.pos);
      } else {
        this.host.setStatus('Hai đối tượng không cắt nhau');
      }
    }
    this.reset();
  }

  protected reset(): void {
    this.first = undefined;
    super.reset();
  }
}

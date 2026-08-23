import type JXG from 'jsxgraph';
import { BaseTool, acquirePoint } from '../base-tool';
import type { PickTarget } from '../picker';
import { lineLikeOf, pointOnLine } from './shared';

/** Khuôn chung cho tool nhận [đường, điểm] theo thứ tự tùy ý. */
abstract class LineAndPointTool extends BaseTool {
  protected line?: JXG.Line;
  protected point?: JXG.Point;

  get steps(): string[] {
    if (this.line) return [`${this.title} — click đường (hoặc điểm)`, 'Click điểm'];
    if (this.point) return [`${this.title} — click đường (hoặc điểm)`, 'Click đường'];
    return [`${this.title} — click đường thẳng/đoạn/tia, hoặc điểm`];
  }

  onPress(target: PickTarget): void {
    if (this.stepIndex === 0) {
      const line = lineLikeOf(target);
      if (line) this.line = line;
      else this.point = acquirePoint(this.host, target);
      this.advanceStep();
      return;
    }
    if (this.line) {
      this.point = acquirePoint(this.host, target);
    } else {
      const line = lineLikeOf(target);
      if (!line) {
        this.host.setStatus('Cần chọn một đường thẳng/đoạn/tia');
        return;
      }
      this.line = line;
    }
    this.create(this.line!, this.point!);
    this.reset();
  }

  onMove(target: PickTarget): void {
    if (this.line && this.stepIndex === 1) {
      const dir = this.previewDir(this.line);
      this.host.preview.showLine(
        { x: target.pos.x - dir.x * 3, y: target.pos.y - dir.y * 3 },
        { x: target.pos.x + dir.x * 3, y: target.pos.y + dir.y * 3 },
      );
    } else if (this.point && this.stepIndex === 1) {
      this.host.preview.showSegment({ x: this.point.X(), y: this.point.Y() }, target.pos);
    }
  }

  protected reset(): void {
    this.line = undefined;
    this.point = undefined;
    super.reset();
  }

  protected abstract previewDir(line: JXG.Line): { x: number; y: number };
  protected abstract create(line: JXG.Line, point: JXG.Point): void;
}

export class PerpendicularTool extends LineAndPointTool {
  readonly id = 'perpendicular';
  readonly icon = 'fa-arrows-turn-right';
  readonly title = 'Đường vuông góc';
  readonly shortcut = 'u';

  protected previewDir(line: JXG.Line): { x: number; y: number } {
    const dx = line.point2.X() - line.point1.X();
    const dy = line.point2.Y() - line.point1.Y();
    const len = Math.hypot(dx, dy) || 1;
    return { x: -dy / len, y: dx / len };
  }

  protected create(line: JXG.Line, point: JXG.Point): void {
    this.host.factory.createPerpendicular(line, point);
  }
}

export class ParallelTool extends LineAndPointTool {
  readonly id = 'parallel';
  readonly icon = 'fa-grip-lines';
  readonly title = 'Đường song song';
  readonly shortcut = 'd';

  protected previewDir(line: JXG.Line): { x: number; y: number } {
    const dx = line.point2.X() - line.point1.X();
    const dy = line.point2.Y() - line.point1.Y();
    const len = Math.hypot(dx, dy) || 1;
    return { x: dx / len, y: dy / len };
  }

  protected create(line: JXG.Line, point: JXG.Point): void {
    if (pointOnLine(this.host, line, { x: point.X(), y: point.Y() })) {
      this.host.setStatus('Điểm đã nằm trên đường — không tạo được đường song song');
      return;
    }
    this.host.factory.createParallel(line, point);
  }
}

export class AltitudeTool extends LineAndPointTool {
  readonly id = 'altitude';
  readonly icon = 'fa-diagram-project';
  readonly title = 'Đường cao';
  readonly shortcut = 'h';

  get steps(): string[] {
    if (this.line) return [`${this.title} — click cạnh đối (hoặc đỉnh)`, 'Click đỉnh'];
    if (this.point) return [`${this.title} — click cạnh đối (hoặc đỉnh)`, 'Click cạnh đối'];
    return [`${this.title} — click đỉnh, hoặc cạnh đối diện`];
  }

  protected previewDir(line: JXG.Line): { x: number; y: number } {
    const dx = line.point2.X() - line.point1.X();
    const dy = line.point2.Y() - line.point1.Y();
    const len = Math.hypot(dx, dy) || 1;
    return { x: -dy / len, y: dx / len };
  }

  protected create(line: JXG.Line, point: JXG.Point): void {
    this.host.factory.createAltitude(point, line);
  }
}

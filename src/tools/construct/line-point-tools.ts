import type JXG from 'jsxgraph';
import { distPointToLine } from '../../geometry/math';
import { BaseTool, acquirePoint } from '../base-tool';
import type { PickTarget } from '../picker';
import { linePickOf, materializeLine, pickEndpoints, type LinePick } from './shared';

/** Khuôn chung cho tool nhận [đường, điểm] theo thứ tự tùy ý. */
abstract class LineAndPointTool extends BaseTool {
  /** Đường đã chọn — có thể là CẠNH ĐA GIÁC, chỉ thành đoạn thật khi tạo. */
  protected line?: LinePick;
  protected point?: JXG.Point;

  get steps(): string[] {
    if (this.line) return [`${this.title} — click đường (hoặc điểm)`, 'Click điểm'];
    if (this.point) return [`${this.title} — click đường (hoặc điểm)`, 'Click đường'];
    return [`${this.title} — click đường thẳng/đoạn/tia/cạnh, hoặc điểm`];
  }

  onPress(target: PickTarget): void {
    if (this.stepIndex === 0) {
      const line = linePickOf(target, true);
      if (line) this.line = line;
      else this.point = acquirePoint(this.host, target);
      this.advanceStep();
      return;
    }
    if (this.line) {
      this.point = acquirePoint(this.host, target);
    } else {
      const line = linePickOf(target, true);
      if (!line) {
        this.host.setStatus('Cần chọn một đường thẳng/đoạn/tia/cạnh đa giác');
        return;
      }
      this.line = line;
    }
    const pick = this.line!;
    const point = this.point!;
    const error = this.validate(pick, point);
    this.reset();
    if (error) {
      // reset() đè status bằng hint → báo lỗi SAU reset
      this.host.setStatus(error);
      return;
    }
    this.create(materializeLine(this.host, pick), point);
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

  /** Hướng đơn vị của đường đã chọn. */
  protected unitDir(pick: LinePick): { x: number; y: number } {
    const [a, b] = pickEndpoints(pick);
    const dx = b.X() - a.X();
    const dy = b.Y() - a.Y();
    const len = Math.hypot(dx, dy) || 1;
    return { x: dx / len, y: dy / len };
  }

  /** Kiểm tra trước khi tạo (chưa tạo gì) — trả thông báo lỗi nếu không dựng được. */
  protected validate(_pick: LinePick, _point: JXG.Point): string | undefined {
    return undefined;
  }

  protected abstract previewDir(pick: LinePick): { x: number; y: number };
  protected abstract create(line: JXG.Line, point: JXG.Point): void;
}

export class PerpendicularTool extends LineAndPointTool {
  readonly id = 'perpendicular';
  readonly icon = 'fa-arrows-turn-right';
  readonly title = 'Đường vuông góc';
  readonly shortcut = 'u';

  protected previewDir(pick: LinePick): { x: number; y: number } {
    const d = this.unitDir(pick);
    return { x: -d.y, y: d.x };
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

  protected previewDir(pick: LinePick): { x: number; y: number } {
    return this.unitDir(pick);
  }

  protected validate(pick: LinePick, point: JXG.Point): string | undefined {
    const [a, b] = pickEndpoints(pick);
    const onLine =
      distPointToLine(
        { x: point.X(), y: point.Y() },
        { x: a.X(), y: a.Y() },
        { x: b.X(), y: b.Y() },
      ) < 1e-3;
    return onLine ? 'Điểm đã nằm trên đường — không tạo được đường song song' : undefined;
  }

  protected create(line: JXG.Line, point: JXG.Point): void {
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

  protected previewDir(pick: LinePick): { x: number; y: number } {
    const d = this.unitDir(pick);
    return { x: -d.y, y: d.x };
  }

  protected create(line: JXG.Line, point: JXG.Point): void {
    this.host.factory.createAltitude(point, line);
  }
}

import type { Vec2 } from '../../geometry/math';
import { simplifyPolyline } from '../../geometry/math';
import { BaseTool } from '../base-tool';
import type { PickTarget } from '../picker';

/** Khoảng cách tối thiểu giữa 2 điểm mẫu (đơn vị thế giới) — chống rung tay. */
const MIN_SAMPLE_DIST = 0.02;
/** Nét ngắn hơn độ dài này bị bỏ qua (click nhầm không phải vẽ). */
const MIN_STROKE_LEN = 0.08;

const polylineLength = (pts: readonly Vec2[]): number => {
  let sum = 0;
  for (let i = 1; i < pts.length; i++) {
    sum += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  }
  return sum;
};

/**
 * GĐ12: bút vẽ tự do — nhấn kéo thả thành một nét. Mẫu lấy theo pointermove
 * (rAF ~60Hz), lọc điểm quá gần; khi nhả chuột đơn giản hóa bằng RDP rồi tạo
 * elType 'stroke' qua factory (undo/redo/save chuẩn như đối tượng thường).
 */
export class PenTool extends BaseTool {
  readonly id = 'pen';
  readonly icon = 'fa-pen';
  readonly title = 'Bút vẽ tự do';
  readonly shortcut = 'w';

  private samples: Vec2[] = [];

  get steps(): string[] {
    return ['Bút vẽ — kéo chuột để vẽ nét, thả để hoàn thành · Esc hủy'];
  }

  onPress(target: PickTarget): void {
    this.samples = [{ ...target.pos }];
    this.host.preview.showFreehand(this.samples);
  }

  onMove(target: PickTarget): void {
    if (this.samples.length === 0) return;
    const last = this.samples[this.samples.length - 1];
    if (Math.hypot(target.pos.x - last.x, target.pos.y - last.y) < MIN_SAMPLE_DIST) return;
    this.samples.push({ ...target.pos });
    this.host.preview.showFreehand(this.samples);
  }

  /** Nhả chuột = chốt nét. `pos=null` (bị ngắt) hoặc nét quá ngắn → hủy. */
  onRelease(pos: Vec2 | null): void {
    if (this.samples.length === 0) return;
    if (pos) {
      const last = this.samples[this.samples.length - 1];
      if (Math.hypot(pos.x - last.x, pos.y - last.y) >= MIN_SAMPLE_DIST) {
        this.samples.push({ ...pos });
      }
    }
    // Nét chỉ gồm các mẫu trùng nhau → simplify trả về [p] (≤2 phần tử).
    const simplified = simplifyPolyline(this.samples);
    this.reset();
    if (simplified.length < 2 || polylineLength(simplified) < MIN_STROKE_LEN) return;
    this.host.factory.createStroke(simplified);
    this.host.setStatus('Đã thêm nét vẽ — kéo tiếp để vẽ nét khác');
  }

  protected reset(): void {
    this.samples = [];
    super.reset();
  }
}

import type { GeometryFactory } from '../engine/factory';

/**
 * Mẫu hình dựng sẵn (GĐ8): build gọi thuần factory API nên mọi đối tượng được
 * quản lý + ghi history như vẽ tay → undo/redo/save/export TikZ miễn phí.
 * Ép tên bằng `{ name }` — caller đảm bảo pool tên đã sạch (replace-first).
 */
export interface TemplateDescriptor {
  readonly id: string;
  readonly label: string;
  build(factory: GeometryFactory): void;
  /**
   * Mức zoom (% so với gốc, 2 = 200%) đặt sau khi chèn, canh tâm theo bbox
   * hình vừa tạo. Không có → zoomFit như mặc định.
   */
  readonly zoom?: number;
}

/** T1 — tam giác nhọn ABC nội tiếp đường tròn tâm O, 3 đường cao AD, BE, CF. */
const buildInscribedAcuteTriangle = (f: GeometryFactory): void => {
  // A đặt tại tọa độ chuẩn (user chốt) → R = |OA|; B, C cùng đáy y = −2,
  // tính lại trên vòng để tam giác VẪN NỘI TIẾP: x = ±√(R² − 4).
  const ax = -1.3341;
  const ay = 3.9554;
  const r2 = ax * ax + ay * ay;
  const baseX = Math.sqrt(r2 - 4);

  const o = f.createFreePoint(0, 0, { name: 'O' });
  const a = f.createFreePoint(ax, ay, { name: 'A' });
  f.createCircleCenterPoint(o, a);
  const b = f.createFreePoint(-baseX, -2, { name: 'B' });
  const c = f.createFreePoint(baseX, -2, { name: 'C' });

  const ab = f.createSegment(a, b);
  const bc = f.createSegment(b, c);
  const ca = f.createSegment(c, a);

  // Tam giác nhọn: dot product ở 3 đỉnh đều dương, chân D/E/F nằm trong cạnh.
  const { foot: d } = f.createAltitude(a, bc, { name: 'D' });
  const { foot: e } = f.createAltitude(b, ca, { name: 'E' });
  const { foot: footF } = f.createAltitude(c, ab, { name: 'F' });

  f.createRightAngleMark(a, d, c);
  f.createRightAngleMark(b, e, a);
  f.createRightAngleMark(c, footF, a);
};

/** T2 — tam giác vuông tại A (∠B > ∠C), đường cao AH xuống cạnh huyền BC. */
const buildRightTriangleAltitude = (f: GeometryFactory): void => {
  const b = f.createFreePoint(0, 0, { name: 'B' });
  const c = f.createFreePoint(6, 0, { name: 'C' });
  // A=(2, 2√2): AB·AC = -8+8 = 0 chính xác; AB=√12 < AC=√24 → ∠B > ∠C.
  const height = 2 * Math.sqrt(2);
  const a = f.createFreePoint(2, height, { name: 'A' });

  f.createSegment(a, b);
  const bc = f.createSegment(b, c);
  f.createSegment(c, a);

  // createAltitude đã bao gồm đoạn AH (foot H + segment).
  const { foot: h } = f.createAltitude(a, bc, { name: 'H' });

  f.createRightAngleMark(b, a, c);
  f.createRightAngleMark(a, h, c);
};

/** T3 — đường tròn (O,R), S ngoài với 2 tia tiếp tuyến SA/SB, nối OS và dây tiếp xúc AB. */
const buildCircleTangents = (f: GeometryFactory): void => {
  const radius = 3;
  const o = f.createFreePoint(0, 0, { name: 'O' });
  // Điểm bán kính trên vòng để ký hiệu (O,R) khớp macro \tkzDrawCircle(O,R).
  const r = f.createFreePoint(0, -radius, { name: 'R' });
  f.createCircleCenterPoint(o, r);

  const s = f.createFreePoint(8, 0, { name: 'S' });
  // Điểm tiếp xúc: x = R²/d, y = ±√(R² − x²) — nằm chính xác trên vòng.
  const dist = Math.hypot(s.X() - o.X(), s.Y() - o.Y());
  const tx = (radius * radius) / dist;
  const ty = Math.sqrt(radius * radius - tx * tx);
  const t1 = f.createFreePoint(tx, ty, { name: 'A' });
  const t2 = f.createFreePoint(tx, -ty, { name: 'B' });

  // Tia tiếp tuyến xuất phát từ S, kéo dài qua tiếp điểm (kiểu SGK).
  f.createRay(s, t1);
  f.createRay(s, t2);
  f.createSegment(o, s);
  // Bán kính nối tới 2 tiếp điểm (thấy vuông giữa bán kính và tiếp tuyến).
  f.createSegment(o, t1);
  f.createSegment(o, t2);
  f.createSegment(t1, t2);
};

export const TEMPLATES: TemplateDescriptor[] = [
  {
    id: 'inscribed-acute-triangle',
    label: 'Tam giác nhọn nội tiếp (O) + 3 đường cao',
    build: buildInscribedAcuteTriangle,
    zoom: 1.4,
  },
  {
    id: 'right-triangle-altitude',
    label: 'Tam giác vuông tại A + đường cao AH',
    build: buildRightTriangleAltitude,
    zoom: 2,
  },
  {
    id: 'circle-tangents',
    label: 'Đường tròn (O,R) + 2 tiếp tuyến từ S',
    build: buildCircleTangents,
    zoom: 1,
  },
];

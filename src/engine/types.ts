import type JXG from 'jsxgraph';
import type { Vec2 } from '../geometry/math';

/** Nguồn truth duy nhất của elType — dùng cho validate khi load file. */
export const GEO_ELEMENT_TYPES = [
  'point',
  'glider',
  'intersection',
  'segment',
  'line',
  'ray',
  'circle',
  'arc',
  'polygon',
  'angle',
  'text',
  // GĐ2 constructions
  'midpoint',
  'perpendicular',
  'perpbisector',
  'parallel',
  'bisector',
  'tangent',
  'measurement',
  'tickmark',
  // GĐ12 nét vẽ tự do
  'stroke',
] as const;

export type GeoElementType = (typeof GEO_ELEMENT_TYPES)[number];

export interface CreationRecord {
  uid: string;
  elType: GeoElementType;
  jxgType: string;
  parentIds: string[];
  params: Record<string, unknown>;
  /** Tên nhãn hiện tại (nếu có) — dùng cho replay/save. */
  name?: string;
}

export interface ManagedElement {
  uid: string;
  element: JXG.GeometryElement;
  record: CreationRecord;
}

export type StylePatch = Record<string, unknown>;

/**
 * Một thao tác trong lịch sử dựng hình — chỉ chứa dữ liệu chiều xuôi.
 * Undo/redo = dịch cursor + dựng lại hình từ đầu theo op (replay-rebuild).
 */
export type HistoryOp =
  | { type: 'create'; record: CreationRecord }
  | { type: 'remove'; uid: string }
  | { type: 'move'; uid: string; from: Vec2; to: Vec2 }
  | { type: 'style'; uid: string; style: StylePatch }
  | { type: 'rename'; uid: string; from: string; to: string }
  /** GĐ11: sửa nội dung text — replay mutate params.content + setText. */
  | { type: 'content'; uid: string; from: string; to: string }
  /** Nhiều op của MỘT hành động người dùng (vd xóa cascade) — undo/redo trọn đơn vị. */
  | { type: 'batch'; ops: HistoryOp[] };

/** File dự án `.json` — chỉ trạng thái hiện tại, cha đứng trước con. */
export interface ProjectFile {
  app: 'geodraw';
  version: 1;
  savedAt: string;
  /** GĐ9: hệ số cỡ chữ tổng thể — omit khi = 1 để file cũ không đổi byte nào. */
  fontScale?: number;
  records: CreationRecord[];
}

export const TYPE_LABELS_VI: Record<GeoElementType, string> = {
  point: 'Điểm',
  glider: 'Điểm trên đối tượng',
  intersection: 'Giao điểm',
  segment: 'Đoạn thẳng',
  line: 'Đường thẳng',
  ray: 'Tia',
  circle: 'Đường tròn',
  arc: 'Cung tròn',
  polygon: 'Đa giác',
  angle: 'Góc',
  text: 'Văn bản',
  // GĐ2
  midpoint: 'Trung điểm',
  perpendicular: 'Vuông góc',
  perpbisector: 'Trung trực',
  parallel: 'Song song',
  bisector: 'Phân giác',
  tangent: 'Tiếp tuyến',
  measurement: 'Số đo',
  tickmark: 'Dấu bằng',
  stroke: 'Nét vẽ',
};

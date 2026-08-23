/** Hai chế độ xuất: macro tkz-euclide (intent) hoặc tọa độ thuần (pure TikZ). */
export type TikZMode = 'macro' | 'coordinate';

export interface ExportOptions {
  mode: TikZMode;
  /** Bọc documentclass standalone + preamble đầy đủ (ngược lại chỉ tikzpicture). */
  standalone: boolean;
  /** Ghi comment % trước mỗi khối đối tượng. */
  comments: boolean;
  /** Xuất nhãn tên điểm. */
  labels: boolean;
  /** Xuất số đo độ dài/góc + tick marks. */
  measurements: boolean;
  /**
   * Hệ số phóng — NHÂN TRỰC TIẾP vào mọi tọa độ/bán kính thay vì dùng
   * tùy chọn [scale=] của TikZ (bán kính tròn/cung không chịu scale của TikZ).
   */
  scale: number;
}

export const DEFAULT_EXPORT_OPTIONS: ExportOptions = {
  mode: 'macro',
  standalone: true,
  comments: true,
  labels: true,
  measurements: true,
  scale: 1,
};

/** Cung cấp tọa độ đã scale của một điểm theo uid (board thật hoặc fixture test). */
export type PointResolver = (uid: string) => { x: number; y: number };

export class TikZExportError extends Error {}

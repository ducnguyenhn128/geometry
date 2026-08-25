/**
 * Bộ icon tool tự vẽ kiểu GeoGebra — SVG inline 24×24, không phụ thuộc Font Awesome CDN.
 *
 * Quy ước thị giác thống nhất:
 *  - Đối tượng ĐẦU VÀO của phép dựng  : nét xám nhạt #94a3b8, chấm rỗng tâm trắng
 *  - KẾT QUẢ do tool tạo ra            : nét xanh #2563eb, đậm hơn
 *  - Icon không phải phép dựng (pointer/điểm/văn bản) dùng màu trung tính/xanh
 */
import type { GeoElementType } from '../../engine/types';

const INPUT = '#94a3b8';
const RESULT = '#2563eb';
const NEUTRAL = '#475569';

const n = (v: number): string => String(Math.round(v * 100) / 100);

const wrap = (body: string): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" aria-hidden="true" ` +
  `fill="none" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;

/** Chấm rỗng (điểm đầu vào tự do). */
const dot = (x: number, y: number): string =>
  `<circle cx="${n(x)}" cy="${n(y)}" r="2" fill="#fff" stroke="${INPUT}" stroke-width="1.6"/>`;

/** Chấm đặc (kết quả/điểm nhấn). */
const mark = (x: number, y: number, r = 2.3, color = RESULT): string =>
  `<circle cx="${n(x)}" cy="${n(y)}" r="${r}" fill="${color}"/>`;

const seg = (
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  color = INPUT,
  w = 1.8,
): string =>
  `<line x1="${n(x1)}" y1="${n(y1)}" x2="${n(x2)}" y2="${n(y2)}" stroke="${color}" stroke-width="${w}"/>`;

/** Dấu góc vuông tại giao (3 cạnh chữ L nhỏ). */
const rightAngle = (path: string): string =>
  `<path d="${path}" stroke="${INPUT}" stroke-width="1.3" fill="none"/>`;

// ─── Nhóm Vẽ ────────────────────────────────────────────────────────────────

const ICON_POINTER = wrap(
  `<path d="M8 3 L8 17.5 L11.6 14.3 L13.9 19.6 L16.4 18.4 L14.1 13.3 L19 13.3 Z" ` +
    `fill="${NEUTRAL}" stroke="#fff" stroke-width="0.8"/>`,
);

const ICON_POINT = wrap(
  `<circle cx="12" cy="12" r="5.4" stroke="${RESULT}" stroke-width="1.2" opacity="0.35"/>` +
    mark(12, 12, 3),
);

const ICON_SEGMENT = wrap(seg(5, 17, 19, 7, RESULT, 2) + dot(5, 17) + dot(19, 7));

const ICON_LINE = wrap(
  seg(3, 18.6, 21, 5.4, RESULT, 2) + dot(8, 14.93) + dot(16, 9.8),
);

const ICON_RAY = wrap(
  seg(5, 17, 17, 7.9, RESULT, 2) +
    `<path d="M19.8 5.5 L17.86 9.19 L15.76 6.51 Z" fill="${RESULT}"/>` +
    dot(5, 17),
);

const ICON_CIRCLE = wrap(
  `<circle cx="10" cy="13" r="6" stroke="${RESULT}" stroke-width="2"/>` +
    mark(10, 13, 2) +
    dot(14.91, 9.55),
);

const ICON_CIRCLE_3P = wrap(
  `<circle cx="12" cy="13" r="7" stroke="${RESULT}" stroke-width="2"/>` +
    dot(5.94, 16.5) +
    dot(12, 6) +
    dot(18.34, 15.96),
);

const ICON_ARC = wrap(
  `<path d="M5.6 17.13 A6.5 6.5 0 0 1 18.11 11.78" stroke="${RESULT}" stroke-width="2"/>` +
    dot(5.6, 17.13) +
    dot(11.43, 7.52) +
    dot(18.11, 11.78),
);

const ICON_POLYGON = wrap(
  `<path d="M6 18.5 L12 5.5 L18.5 18.5 Z" stroke="${RESULT}" stroke-width="2" ` +
    `fill="rgba(37,99,235,0.10)"/>` +
    dot(6, 18.5) +
    dot(12, 5.5) +
    dot(18.5, 18.5),
);

const ICON_ANGLE = wrap(
  seg(6.5, 18, 20.5, 18, INPUT) +
    seg(6.5, 18, 17.22, 9, INPUT) +
    `<path d="M13 18 A6.5 6.5 0 0 0 11.48 13.82" stroke="${RESULT}" stroke-width="2"/>` +
    dot(6.5, 18),
);

const ICON_TEXT = wrap(
  `<path d="M7.5 6.5 H16.5 M12 6.5 V19" stroke="${RESULT}" stroke-width="2.2"/>`,
);

// ─── Nhóm Dựng ──────────────────────────────────────────────────────────────

const ICON_INTERSECT = wrap(
  seg(4, 19, 20, 6, INPUT) + seg(5, 6, 19, 19, INPUT) + mark(12, 12.5, 2.5),
);

const ICON_MIDPOINT = wrap(
  seg(5, 17.5, 19, 6.5, INPUT, 1.6) +
    seg(7.39, 13.33, 9.61, 16.17, INPUT, 1.4) +
    seg(14.39, 7.83, 16.61, 10.67, INPUT, 1.4) +
    dot(5, 17.5) +
    dot(19, 6.5) +
    mark(12, 12, 2.4),
);

const ICON_PERP_BISECTOR = wrap(
  seg(5, 17.5, 19, 6.5, INPUT, 1.6) +
    seg(6.13, 4.52, 17.87, 19.47, RESULT, 2) +
    rightAngle('M14.05 10.39 L12.44 8.34 L10.39 9.95') +
    dot(5, 17.5) +
    dot(19, 6.5),
);

const ICON_PERPENDICULAR = wrap(
  seg(4, 16.5, 20, 12.5, INPUT) +
    seg(10.67, 2.16, 13.33, 12.84, RESULT, 2) +
    rightAngle('M14.33 13.92 L13.75 11.59 L11.42 12.17') +
    dot(12, 7.5),
);

const ICON_ALTITUDE = wrap(
  seg(5, 18.5, 19.5, 18.5, INPUT, 1.5) +
    seg(5, 18.5, 12, 5.5, INPUT, 1.5) +
    seg(12, 5.5, 19.5, 18.5, INPUT, 1.5) +
    seg(12, 5.5, 12, 18.5, RESULT, 2) +
    rightAngle('M12 16.1 L14.4 16.1 L14.4 18.5') +
    dot(5, 18.5) +
    dot(12, 5.5) +
    dot(19.5, 18.5),
);

const ICON_PARALLEL = wrap(
  seg(4, 9.5, 20, 3.9, INPUT) + seg(4, 19.5, 20, 13.9, RESULT, 2) + dot(12, 16.7),
);

const ICON_BISECTOR = wrap(
  seg(6, 18.5, 20, 18.5, INPUT) +
    seg(6, 18.5, 12.5, 7.24, INPUT) +
    seg(6, 18.5, 19.86, 10.5, RESULT, 2) +
    `<path d="M11.5 18.5 A5.5 5.5 0 0 0 8.75 13.74" stroke="${INPUT}" stroke-width="1.3"/>` +
    dot(6, 18.5),
);

const ICON_TANGENT = wrap(
  `<circle cx="9" cy="14" r="5" stroke="${INPUT}" stroke-width="1.8"/>` +
    seg(20, 5.5, 5.16, 9.93, RESULT, 2) +
    mark(7.56, 9.21, 1.8) +
    dot(20, 5.5),
);

// ─── Đối tượng không có tool tương ứng (dùng ở panel Đối tượng) ─────────────

const ICON_MEASUREMENT = wrap(
  `<g transform="rotate(-30 12 12)">` +
    `<rect x="3.5" y="9" width="17" height="6" rx="1.2" fill="#fff" stroke="${RESULT}" stroke-width="1.5"/>` +
    seg(7, 9, 7, 11.6, RESULT, 1.3) +
    seg(10.5, 9, 10.5, 11, RESULT, 1.3) +
    seg(14, 9, 14, 11.6, RESULT, 1.3) +
    seg(17.5, 9, 17.5, 11, RESULT, 1.3) +
    `</g>`,
);

const ICON_TICKMARK = wrap(
  seg(4, 16.5, 20, 8.5, INPUT, 1.6) +
    seg(9.22, 11.87, 10.84, 15.09, RESULT, 2) +
    seg(13.16, 9.91, 14.78, 13.13, RESULT, 2),
);

const ICON_FALLBACK = wrap(
  `<circle cx="9" cy="14" r="5" stroke="${INPUT}" stroke-width="1.6"/>` +
    `<path d="M12 5 L20 19 H4 Z" stroke="${INPUT}" stroke-width="1.6"/>`,
);

// GĐ12: bút vẽ tự do — nét lượn màu xanh (kết quả) + ngòi bút nghiêng xám
const ICON_PEN = wrap(
  `<path d="M3.5 17 C6 13 7.5 19.5 10 15.5 C12 12.2 13.2 17 15.8 12.4" ` +
    `stroke="${RESULT}" stroke-width="2"/>` +
    `<path d="M16.6 4.6 L20.9 8.9 L14.6 13 L12.5 10.9 Z" fill="${NEUTRAL}"/>` +
    `<path d="M12.5 10.9 L11.5 14 L14.6 13 Z" fill="${INPUT}"/>`,
);

/** Icon cho mỗi tool trong registry — key khớp ToolDescriptor.id. */
export const TOOL_ICONS: Record<string, string> = {
  pointer: ICON_POINTER,
  point: ICON_POINT,
  segment: ICON_SEGMENT,
  line: ICON_LINE,
  ray: ICON_RAY,
  circle: ICON_CIRCLE,
  circle3p: ICON_CIRCLE_3P,
  arc: ICON_ARC,
  polygon: ICON_POLYGON,
  angle: ICON_ANGLE,
  text: ICON_TEXT,
  pen: ICON_PEN,
  intersect: ICON_INTERSECT,
  midpoint: ICON_MIDPOINT,
  perpbisector: ICON_PERP_BISECTOR,
  perpendicular: ICON_PERPENDICULAR,
  altitude: ICON_ALTITUDE,
  parallel: ICON_PARALLEL,
  bisector: ICON_BISECTOR,
  tangent: ICON_TANGENT,
};

/** Map elType (record) → icon, dùng cho panel Danh sách đối tượng. */
export const ELTYPE_ICONS: Record<GeoElementType, string> = {
  point: ICON_POINT,
  glider: ICON_POINT,
  intersection: ICON_INTERSECT,
  segment: ICON_SEGMENT,
  line: ICON_LINE,
  ray: ICON_RAY,
  circle: ICON_CIRCLE,
  arc: ICON_ARC,
  polygon: ICON_POLYGON,
  angle: ICON_ANGLE,
  text: ICON_TEXT,
  midpoint: ICON_MIDPOINT,
  perpendicular: ICON_PERPENDICULAR,
  perpbisector: ICON_PERP_BISECTOR,
  parallel: ICON_PARALLEL,
  bisector: ICON_BISECTOR,
  tangent: ICON_TANGENT,
  measurement: ICON_MEASUREMENT,
  tickmark: ICON_TICKMARK,
  stroke: ICON_PEN,
};

export function toolIconSvg(toolId: string): string {
  return TOOL_ICONS[toolId] ?? ICON_FALLBACK;
}

export function elTypeIconSvg(elType: GeoElementType): string {
  return ELTYPE_ICONS[elType] ?? ICON_FALLBACK;
}

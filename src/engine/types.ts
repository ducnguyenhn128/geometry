import type JXG from 'jsxgraph';

export type GeoElementType =
  | 'point'
  | 'glider'
  | 'intersection'
  | 'segment'
  | 'line'
  | 'ray'
  | 'circle'
  | 'arc'
  | 'polygon'
  | 'angle'
  | 'text'
  // GĐ2 constructions
  | 'midpoint'
  | 'perpendicular'
  | 'perpbisector'
  | 'parallel'
  | 'bisector'
  | 'tangent'
  | 'measurement'
  | 'tickmark';

export interface CreationRecord {
  uid: string;
  elType: GeoElementType;
  jxgType: string;
  parentIds: string[];
  params: Record<string, unknown>;
}

export interface ManagedElement {
  uid: string;
  element: JXG.GeometryElement;
  record: CreationRecord;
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
};

export const TYPE_ICONS: Record<GeoElementType, string> = {
  point: 'fa-circle-dot',
  glider: 'fa-circle-dot',
  intersection: 'fa-circle-plus',
  segment: 'fa-minus',
  line: 'fa-grip-lines',
  ray: 'fa-arrow-right-long',
  circle: 'fa-circle-notch',
  arc: 'fa-archway',
  polygon: 'fa-draw-polygon',
  angle: 'fa-angle-left',
  text: 'fa-font',
  // GĐ2
  midpoint: 'fa-circle-dot',
  perpendicular: 'fa-arrows-turn-right',
  perpbisector: 'fa-arrows-turn-right',
  parallel: 'fa-grip-lines',
  bisector: 'fa-arrows-split-up-and-left',
  tangent: 'fa-hand-point-right',
  measurement: 'fa-ruler',
  tickmark: 'fa-equals',
};

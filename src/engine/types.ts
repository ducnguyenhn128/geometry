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
  | 'text';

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
};

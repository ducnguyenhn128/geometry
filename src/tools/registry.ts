import type { BaseTool, ToolHost } from './base-tool';
import { PointTool, CircleTool, Circle3PTool, ArcTool } from './drawing/basic-shape-tools';
import {
  PolygonTool,
  AngleTool,
  TextTool,
} from './drawing/composite-tools';
import { LineTool, RayTool, SegmentTool } from './drawing/two-point-tools';
import { PenTool } from './drawing/pen-tool';
import { PointerTool } from './pointer-tool';
import { IntersectTool } from './construct/intersect-tool';
import { MidpointTool, PerpBisectorTool } from './construct/point-pair-tools';
import { PerpendicularTool, ParallelTool, AltitudeTool } from './construct/line-point-tools';
import { BisectorTool } from './construct/bisector-tool';
import { TangentTool } from './construct/tangent-tool';

export interface ToolDescriptor {
  readonly id: string;
  readonly icon: string;
  readonly title: string;
  readonly shortcut: string;
  create(host: ToolHost): BaseTool;
}

export const TOOL_DESCRIPTORS: ToolDescriptor[] = [
  {
    id: 'pointer',
    icon: 'fa-mouse-pointer',
    title: 'Chọn / Di chuyển',
    shortcut: 'v',
    create: (h) => new PointerTool(h),
  },
  {
    id: 'point',
    icon: 'fa-circle-dot',
    title: 'Điểm',
    shortcut: 'p',
    create: (h) => new PointTool(h),
  },
  {
    id: 'segment',
    icon: 'fa-minus',
    title: 'Đoạn thẳng',
    shortcut: 's',
    create: (h) => new SegmentTool(h),
  },
  {
    id: 'line',
    icon: 'fa-grip-lines',
    title: 'Đường thẳng',
    shortcut: 'l',
    create: (h) => new LineTool(h),
  },
  {
    id: 'ray',
    icon: 'fa-arrow-right-long',
    title: 'Tia',
    shortcut: 'r',
    create: (h) => new RayTool(h),
  },
  {
    id: 'circle',
    icon: 'fa-circle-notch',
    title: 'Đường tròn (tâm–điểm)',
    shortcut: 'c',
    create: (h) => new CircleTool(h),
  },
  {
    id: 'circle3p',
    icon: 'fa-circle',
    title: 'Đường tròn qua 3 điểm',
    shortcut: 'o',
    create: (h) => new Circle3PTool(h),
  },
  {
    id: 'arc',
    icon: 'fa-archway',
    title: 'Cung tròn (đầu–giữa–cuối)',
    shortcut: 'a',
    create: (h) => new ArcTool(h),
  },
  {
    id: 'polygon',
    icon: 'fa-draw-polygon',
    title: 'Đa giác',
    shortcut: 'g',
    create: (h) => new PolygonTool(h),
  },
  {
    id: 'angle',
    icon: 'fa-angle-left',
    title: 'Góc (cánh–đỉnh–cánh)',
    shortcut: 'n',
    create: (h) => new AngleTool(h),
  },
  {
    id: 'text',
    icon: 'fa-font',
    title: 'Văn bản',
    shortcut: 't',
    create: (h) => new TextTool(h),
  },
  {
    id: 'pen',
    icon: 'fa-pen',
    title: 'Bút vẽ tự do',
    shortcut: 'w',
    create: (h) => new PenTool(h),
  },
  {
    id: 'intersect',
    icon: 'fa-circle-plus',
    title: 'Giao điểm',
    shortcut: 'i',
    create: (h) => new IntersectTool(h),
  },
  {
    id: 'midpoint',
    icon: 'fa-circle-dot',
    title: 'Trung điểm',
    shortcut: 'm',
    create: (h) => new MidpointTool(h),
  },
  {
    id: 'perpbisector',
    icon: 'fa-arrows-turn-right',
    title: 'Đường trung trực',
    shortcut: 'b',
    create: (h) => new PerpBisectorTool(h),
  },
  {
    id: 'perpendicular',
    icon: 'fa-arrows-turn-right',
    title: 'Đường vuông góc',
    shortcut: 'u',
    create: (h) => new PerpendicularTool(h),
  },
  {
    id: 'altitude',
    icon: 'fa-diagram-project',
    title: 'Đường cao',
    shortcut: 'h',
    create: (h) => new AltitudeTool(h),
  },
  {
    id: 'parallel',
    icon: 'fa-grip-lines',
    title: 'Đường song song',
    shortcut: 'd',
    create: (h) => new ParallelTool(h),
  },
  {
    id: 'bisector',
    icon: 'fa-arrows-split-up-and-left',
    title: 'Phân giác',
    shortcut: 'f',
    create: (h) => new BisectorTool(h),
  },
  {
    id: 'tangent',
    icon: 'fa-hand-point-right',
    title: 'Tiếp tuyến',
    shortcut: 'k',
    create: (h) => new TangentTool(h),
  },
];

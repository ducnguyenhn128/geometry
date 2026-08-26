import type { CreationRecord } from '../engine/types';
import { TYPE_LABELS_VI } from '../engine/types';
import type { Vec2 } from '../geometry/math';
import { fmtTikZNumber } from './format';
import { collectUsedNames, HelperNamePool } from './names';
import type { ExportOptions, PointResolver } from './types';
import { DEFAULT_EXPORT_OPTIONS, TikZExportError } from './types';

/** Nhóm elType là ĐIỂM (có tên — xuất \tkzDefPoint / \coordinate). */
export const POINT_FAMILY = new Set(['point', 'glider', 'intersection', 'midpoint']);

/** Màu theme mặc định của app — không phát \definecolor cho chúng. */
const DEFAULT_COLORS = ['#2563eb', '#1e293b', '#3b82f6'];
const HEX_RE = /^#[0-9a-fA-F]{6}$/;

export interface PointDot {
  name: string;
  x: number;
  y: number;
}

export interface Ctx {
  byUid: Map<string, CreationRecord>;
  opts: ExportOptions;
  helpers: HelperNamePool;
  /** Tọa độ đã nhân scale. */
  resolve: (uid: string) => Vec2;
  defLines: string[];
  drawLines: string[];
  colorDefs: string[];
  colorNames: Map<string, string>;
  /** Điểm visible có tên — chốt hình bằng \tkzDrawPoints / \fill. */
  pointDots: PointDot[];
  /** uid đường → cặp tên điểm biểu diễn (cho \tkzInterLL/LC). */
  lineRepr: Map<string, [string, string]>;
  /** uid đường tròn → (tâm, điểm biên). */
  circleRepr: Map<string, { center: string; bound: string }>;
}

export const mustRec = (ctx: Ctx, uid: string): CreationRecord => {
  const rec = ctx.byUid.get(uid);
  if (!rec) throw new TikZExportError(`Thiếu bản ghi của đối tượng ${uid}`);
  return rec;
};

export const styleOf = (rec: CreationRecord): Record<string, unknown> =>
  (rec.params.style as Record<string, unknown> | undefined) ?? {};

export const isVisible = (rec: CreationRecord): boolean =>
  styleOf(rec).visible !== false;

/**
 * Đăng ký hex thành màu xcolor có tên; trả undefined với hex mặc định/hỏng.
 * `allowTheme`: bỏ qua suppression hex theme — dùng cho MÀU TÔ, vì giá trị
 * nằm trong `params.style` là chủ ý của người dùng (không phải default tạo mới).
 */
export const styleColorName = (
  ctx: Ctx,
  value: unknown,
  opts?: { allowTheme?: boolean },
): string | undefined => {
  if (typeof value !== 'string' || !HEX_RE.test(value)) return undefined;
  const hex = value.toLowerCase();
  if (!opts?.allowTheme && DEFAULT_COLORS.includes(hex)) return undefined;
  const existing = ctx.colorNames.get(hex);
  if (existing) return existing;
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  const name = `gdc${ctx.colorNames.size + 1}`;
  ctx.colorNames.set(hex, name);
  ctx.colorDefs.push(`\\definecolor{${name}}{RGB}{${r},${g},${b}}`);
  return name;
};

/** Ghi chú % đầu mỗi khối đối tượng khi bật comments. */
export const blockComment = (ctx: Ctx, rec: CreationRecord): void => {
  if (!ctx.opts.comments) return;
  const label = TYPE_LABELS_VI[rec.elType];
  // GĐ13: text tự do bị skip trước blockComment nên chỉ điểm mới vào defLines.
  const target = POINT_FAMILY.has(rec.elType) ? ctx.defLines : ctx.drawLines;
  target.push(`% --- ${label}${rec.name ? ` ${rec.name}` : ''}`);
};

/** Tên LaTeX của điểm theo uid; điểm không tên fallback helper định nghĩa bằng tọa độ. */
export const pointName = (ctx: Ctx, uid: string): string => {
  const rec = mustRec(ctx, uid);
  if (!POINT_FAMILY.has(rec.elType)) {
    throw new TikZExportError(
      `Không thể lấy tên điểm từ đối tượng loại ${rec.elType}`,
    );
  }
  if (rec.name) return rec.name;
  const helper = ctx.helpers.take();
  emitPointDef(ctx, helper, ctx.resolve(uid));
  return helper;
};

export const emitPointDef = (ctx: Ctx, name: string, p: Vec2): void => {
  if (ctx.opts.mode === 'macro') {
    ctx.defLines.push(
      `\\tkzDefPoint(${fmtTikZNumber(p.x)},${fmtTikZNumber(p.y)}){${name}}`,
    );
  } else {
    ctx.defLines.push(
      `\\coordinate (${name}) at (${fmtTikZNumber(p.x)},${fmtTikZNumber(p.y)});`,
    );
  }
};

export const buildCtx = (
  records: CreationRecord[],
  resolver: PointResolver,
  opts: ExportOptions,
): Ctx => {
  const scale = opts.scale > 0 ? opts.scale : 1;
  return {
    byUid: new Map(records.map((r) => [r.uid, r])),
    opts,
    helpers: new HelperNamePool(collectUsedNames(records)),
    resolve: (uid) => {
      const p = resolver(uid);
      return { x: p.x * scale, y: p.y * scale };
    },
    defLines: [],
    drawLines: [],
    colorDefs: [],
    colorNames: new Map(),
    pointDots: [],
    lineRepr: new Map(),
    circleRepr: new Map(),
  };
};

export const wrapOutput = (opts: ExportOptions, ctx: Ctx): string => {
  const body = [...ctx.colorDefs, ...ctx.defLines, ...ctx.drawLines]
    .filter((l) => l.length > 0)
    .join('\n');
  const header =
    opts.mode === 'macro'
      ? '% Sinh bởi GeoDraw v2 — chế độ macro (tkz-euclide)'
      : '% Sinh bởi GeoDraw v2 — chế độ tọa độ (pure TikZ)';
  const picture = ['\\begin{tikzpicture}', body, '\\end{tikzpicture}'].join('\n');

  if (!opts.standalone) {
    const note =
      opts.mode === 'macro'
        ? '% Yêu cầu: \\usepackage{tkz-euclide} (đã kiểm chứng 5.13c)' +
          ' và \\usepackage[T5]{fontenc} nếu có tiếng Việt'
        : '% Chỉ cần TikZ core — không cần tkz-euclide';
    return [header, note, picture].join('\n');
  }
  const preamble =
    opts.mode === 'macro'
      ? [
          '\\documentclass[border=5mm]{standalone}',
          '\\usepackage[T5]{fontenc}',
          '\\usepackage{tkz-euclide}',
        ]
      : [
          '\\documentclass[border=5mm]{standalone}',
          '\\usepackage[T5]{fontenc}',
          // Thiếu dòng này thì pdflatex báo "Environment tikzpicture undefined".
          '\\usepackage{tikz}',
        ];
  return [...preamble, '\\begin{document}', picture, '\\end{document}'].join('\n');
};

export const defaultOptions = (): ExportOptions => ({ ...DEFAULT_EXPORT_OPTIONS });

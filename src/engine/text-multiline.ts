import type JXG from 'jsxgraph';

/**
 * GĐ13: render văn bản NHIỀU DÒNG trong cùng một phần tử JXG.Text.
 *
 * Ràng buộc: JSXGraph display:'internal' chỉ ghi MỘT DOM Text node
 * (renderer svg.js: `rendNodeText.data = content`) nên mọi ký tự xuống dòng
 * bị thu thành khoảng trắng. Cách lách không đổi data model: thay DOM Text đó
 * bằng các `<tspan>` — mỗi dòng một tspan với `dy` tương đối (+1.25em) và
 * `dx = −độ rộng dòng trước` để con trỏ ngắt về đầu dòng. Vì dy/dx tương đối,
 * pan/zoom/kéo chữ KHÔNG cần tính lại; chỉ sync khi nội dung/cỡ chữ đổi
 * (factory gọi tại các điểm mutation).
 *
 * Cache `htmlStr` của renderer KHÔNG đụng tới: khi đang đa dòng, node gốc bị
 * detach khỏi cây nhưng renderer vẫn ghi `.data` vào nó (vô hại trên màn hình)
 * — nhờ vậy node luôn chứa nội dung mới nhất và gắn lại được ngay khi số dòng
 * về 1 mà không cần biết giá trị hiện tại.
 */

/** Hệ số chiều cao dòng (em) giữa hai dòng kề nhau. */
export const LINE_HEIGHT_EM = 1.25;

const SVG_NS = 'http://www.w3.org/2000/svg';
/** Dòng rỗng → nbsp: tspan rỗng không tiêu thụ dy nên baseline sẽ đứng yên. */
const EMPTY_LINE_PLACEHOLDER = '\u00A0';
/** Attribute đánh dấu tspan do module này sinh ra (để dọn đúng khi re-sync). */
const LINE_ATTR = 'data-gd-line';

/** Chuẩn hóa nội dung từ editor: CRLF/CR → LF, trim hai đầu khối, GIỮ dòng trống ở giữa. */
export const normalizeMultiline = (raw: string): string =>
  raw.replace(/\r\n?/g, '\n').trim();

/** Tách nội dung thành các dòng (giữ nguyên dòng trống). */
export const splitMultiline = (content: string): string[] => content.split('\n');

interface MultilineParts {
  node: SVGTextElement;
  /** DOM Text gốc của JSXGraph — detach khi đa dòng, gắn lại khi về 1 dòng. */
  original: Text;
}

/** Node gốc lưu theo rendNode — sống sót qua các lần detach/re-append. */
const ORIGINAL_NODES = new WeakMap<SVGTextElement, Text>();

const internalsOf = (el: JXG.Text): MultilineParts | null => {
  const node = (el as unknown as { rendNode?: unknown }).rendNode;
  if (!(node instanceof SVGTextElement)) return null;
  const known = ORIGINAL_NODES.get(node);
  if (known) return { node, original: known };
  for (const child of Array.from(node.childNodes)) {
    if (child.nodeType === Node.TEXT_NODE) {
      const original = child as Text;
      ORIGINAL_NODES.set(node, original);
      return { node, original };
    }
  }
  return null;
};

let measureCtx: CanvasRenderingContext2D | null | undefined;

/** Độ rộng px của một dòng theo font hiện hành của node — dùng cho dx về đầu dòng. */
const measureLinePx = (node: SVGTextElement, line: string): number => {
  if (measureCtx === undefined) {
    measureCtx = document.createElement('canvas').getContext('2d');
  }
  const ctx = measureCtx;
  if (!ctx) return 0;
  const s = window.getComputedStyle(node);
  ctx.font = `${s.fontStyle} ${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
  return ctx.measureText(line).width;
};

const removeGeneratedTspans = (node: SVGTextElement): void => {
  for (const t of Array.from(node.querySelectorAll(`tspan[${LINE_ATTR}]`))) {
    t.remove();
  }
};

/** Dựng các tspan đa dòng; anchorY 'middle' của JSXGraph giữ nguyên → căn tâm khối. */
const buildTspans = (parts: MultilineParts, lines: string[]): void => {
  const { node, original } = parts;
  removeGeneratedTspans(node);
  if (original.parentNode === node) node.removeChild(original);

  const stepDy = `${LINE_HEIGHT_EM}em`;
  // Dòng đầu lệch lên để TÂM KHỐI trùng điểm neo (anchorY middle của JSXGraph).
  const firstDy = `${(-(lines.length - 1) / 2) * LINE_HEIGHT_EM}em`;
  let prevWidth = 0;
  for (const [i, line] of lines.entries()) {
    const tspan = document.createElementNS(SVG_NS, 'tspan');
    tspan.setAttribute(LINE_ATTR, '');
    tspan.setAttribute('dy', i === 0 ? firstDy : stepDy);
    if (i > 0 && prevWidth > 0.01) {
      tspan.setAttribute('dx', (-prevWidth).toFixed(2));
    }
    const shown = line === '' ? EMPTY_LINE_PLACEHOLDER : line;
    tspan.textContent = shown;
    node.appendChild(tspan);
    prevWidth = line === '' ? 0 : measureLinePx(node, shown);
  }
};

/** Về 1 dòng: dọn tspan, gắn lại DOM Text gốc (renderer vẫn giữ data mới nhất). */
const restoreSingleLine = (parts: MultilineParts): void => {
  const { node, original } = parts;
  removeGeneratedTspans(node);
  if (original.parentNode !== node) node.appendChild(original);
};

/**
 * Đồng bộ render theo nội dung. n≤1 → trả về trạng thái mặc định JSXGraph
 * (file cũ/text 1 dòng bất biến); n>1 → dựng tspan. Idempotent.
 */
export const syncMultilineText = (el: JXG.Text, content: string): void => {
  const parts = internalsOf(el);
  if (!parts) return;
  const lines = splitMultiline(content);
  if (lines.length > 1) buildTspans(parts, lines);
  else restoreSingleLine(parts);
};

/** Escape chuỗi văn bản thường thành an toàn trong LaTeX (node text). */
export const escapeLatexText = (s: string): string => {
  const BS = '\u0000BS\u0000';
  return s
    .replace(/\\/g, BS)
    .replace(/([#$%&_{}])/g, '\\$1')
    .replace(/~/g, '\\textasciitilde{}')
    .replace(/\^/g, '\\textasciicircum{}')
    .replace(new RegExp(BS, 'g'), '\\textbackslash{}');
};

/**
 * GĐ11: ký hiệu toán Unicode do tool Văn bản chèn → macro LaTeX tương ứng.
 * pdflatex (T5 fontenc) không có glyph cho các ký tự này ở text mode — gọi SAU
 * escapeLatexText (escape không đụng tới các ký tự Unicode này).
 */
const LATEX_MATH_SYMBOLS: readonly (readonly [string, string])[] = [
  ['°', '$^\\circ$'],
  ['∠', '$\\angle$'],
  ['△', '$\\triangle$'],
  ['∽', '$\\sim$'],
  ['∼', '$\\sim$'],
  ['⊥', '$\\perp$'],
  ['∥', '$\\parallel$'],
  ['⌒', '$\\frown$'],
  ['≅', '$\\cong$'],
  ['⊙', '$\\odot$'],
];

/** Thay mọi ký hiệu toán Unicode bằng macro LaTeX (nội dung node). */
export const latexMathSymbols = (s: string): string => {
  let out = s;
  for (const [ch, tex] of LATEX_MATH_SYMBOLS) {
    if (out.includes(ch)) out = out.split(ch).join(tex);
  }
  return out;
};

/**
 * Pool tên phụ cho các điểm helper exporter tự sinh (hướng phân giác, tiếp
 * điểm, tâm ngoại tiếp…) — bỏ qua mọi tên đã có trên hình để tránh đụng nhãn.
 */
export class HelperNamePool {
  private counter = 0;

  constructor(private readonly usedNames: Set<string>) {}

  take(): string {
    for (;;) {
      this.counter += 1;
      const candidate = `gdH${this.counter}`;
      if (!this.usedNames.has(candidate)) {
        this.usedNames.add(candidate);
        return candidate;
      }
    }
  }
}

/** Gom tên điểm hiện có trên hình (chặn pool helper trùng nhãn user). */
export const collectUsedNames = (
  records: { elType: string; name?: string }[],
): Set<string> =>
  new Set(records.map((r) => r.name).filter((n): n is string => !!n));

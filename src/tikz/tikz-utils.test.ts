import { describe, expect, it } from 'vitest';
import { escapeLatexText, HelperNamePool, collectUsedNames, latexMathSymbols } from './names';
import { fmtTikZNumber, labelPosWord } from './format';

describe('fmtTikZNumber', () => {
  it('bỏ số 0/dấu chấm thừa và làm tròn 4 chữ số', () => {
    expect(fmtTikZNumber(4)).toBe('4');
    expect(fmtTikZNumber(2.5)).toBe('2.5');
    expect(fmtTikZNumber(-3)).toBe('-3');
    expect(fmtTikZNumber(1 / 3)).toBe('0.3333');
    expect(fmtTikZNumber(Math.SQRT2)).toBe('1.4142');
    expect(fmtTikZNumber(Number.NaN)).toBe('0');
    expect(fmtTikZNumber(-0)).toBe('0');
  });
});

describe('labelPosWord', () => {
  it('phát vị trí 8 hướng theo vector', () => {
    expect(labelPosWord(5, 0)).toBe('right');
    expect(labelPosWord(0, -5)).toBe('below');
    expect(labelPosWord(0, 5)).toBe('above');
    expect(labelPosWord(-5, 0)).toBe('left');
    expect(labelPosWord(5, 5)).toBe('above right');
    expect(labelPosWord(-5, -5)).toBe('below left');
  });
});

describe('escapeLatexText', () => {
  it('escape ký tự đặc biệt LaTeX, giữ tiếng Việt', () => {
    expect(escapeLatexText('a_b')).toBe('a\\_b');
    expect(escapeLatexText('50%')).toBe('50\\%');
    expect(escapeLatexText('a#b$c')).toBe('a\\#b\\$c');
    expect(escapeLatexText('x^2~y')).toBe('x\\textasciicircum{}2\\textasciitilde{}y');
    expect(escapeLatexText('đường vuông góc')).toBe('đường vuông góc');
    expect(escapeLatexText('\\frac{1}{2}')).toBe(
      '\\textbackslash{}frac\\{1\\}\\{2\\}',
    );
  });
});

describe('latexMathSymbols — GĐ11', () => {
  it('map ký hiệu toán Unicode sang macro LaTeX', () => {
    expect(latexMathSymbols('△ABC')).toBe('$\\triangle$ABC');
    expect(latexMathSymbols('△ABC ∽ △DEF')).toBe(
      '$\\triangle$ABC $\\sim$ $\\triangle$DEF',
    );
    expect(latexMathSymbols('∠B = 45°')).toBe('$\\angle$B = 45$^\\circ$');
    expect(latexMathSymbols('AB ⊥ CD, AB ∥ CD')).toBe(
      'AB $\\perp$ CD, AB $\\parallel$ CD',
    );
    expect(latexMathSymbols('⌒AB ≅ ⊙O ∼ x')).toBe(
      '$\\frown$AB $\\cong$ $\\odot$O $\\sim$ x',
    );
  });

  it('không đụng chuỗi không có ký hiệu', () => {
    expect(latexMathSymbols('Diện tích = 12')).toBe('Diện tích = 12');
    expect(latexMathSymbols('')).toBe('');
  });

  it('kết hợp sau escapeLatexText (thứ tự dùng trong exporter)', () => {
    const out = latexMathSymbols(escapeLatexText('△_1 50%'));
    expect(out).toBe('$\\triangle$\\_1 50\\%');
  });
});

describe('HelperNamePool', () => {
  it('bỏ qua tên đã có trên hình', () => {
    const pool = new HelperNamePool(new Set(['gdH1', 'A']));
    expect(pool.take()).toBe('gdH2');
    expect(pool.take()).toBe('gdH3');
  });

  it('collectUsedNames gom tên hiện có', () => {
    const used = collectUsedNames([
      { elType: 'point', name: 'A' },
      { elType: 'segment' },
      { elType: 'midpoint', name: 'M' },
    ]);
    expect(used.has('A')).toBe(true);
    expect(used.has('M')).toBe(true);
    expect(used.size).toBe(2);
  });
});

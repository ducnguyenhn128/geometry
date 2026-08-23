import { describe, expect, it } from 'vitest';
import { clamp, formatNumber, snapToGrid } from './math';

describe('clamp', () => {
  it('giữ giá trị trong khoảng', () => {
    expect(clamp(5, 0, 10)).toBe(5);
    expect(clamp(-3, 0, 10)).toBe(0);
    expect(clamp(15, 0, 10)).toBe(10);
  });
});

describe('snapToGrid', () => {
  it('làm tròn tới bội của bước lưới', () => {
    expect(snapToGrid(0.4, 1)).toBe(0);
    expect(snapToGrid(2.7, 1)).toBe(3);
    expect(snapToGrid(11, 5)).toBe(10);
    expect(snapToGrid(-2.3, 1)).toBe(-2);
  });

  it('bước <= 0 thì giữ nguyên', () => {
    expect(snapToGrid(1.23, 0)).toBe(1.23);
  });
});

describe('formatNumber', () => {
  it('bỏ số 0 thừa', () => {
    expect(formatNumber(1.5)).toBe('1.5');
    expect(formatNumber(2.0)).toBe('2');
    expect(formatNumber(-0.333333, 3)).toBe('-0.333');
  });
});

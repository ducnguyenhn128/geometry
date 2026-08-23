export const clamp = (value: number, min: number, max: number): number =>
  Math.min(Math.max(value, min), max);

/** Làm tròn giá trị tới bội của bước lưới (bước <= 0 thì giữ nguyên). */
export const snapToGrid = (value: number, step: number): number => {
  if (step <= 0) return value;
  return Math.round(value / step) * step;
};

/** Format số: bỏ số 0 và dấu chấm thừa, giới hạn chữ số thập phân. */
export const formatNumber = (value: number, digits = 2): string => {
  const fixed = value.toFixed(digits);
  return fixed.includes('.') ? fixed.replace(/\.?0+$/, '') : fixed;
};

/**
 * Format số cho mã TikZ — CHUẨN HÓA 1 NƠI để golden-file test ổn định:
 * làm tròn 4 chữ số thập phân, bỏ số 0/dấu chấm thừa ("4" · "2.5" · "1.4142").
 */
export const fmtTikZNumber = (n: number): string => {
  if (!Number.isFinite(n)) return '0';
  return String(Math.round(n * 10000) / 10000);
};

/** Vị trí nhãn 8 hướng theo vector từ trọng tâm hình tới điểm. */
export const labelPosWord = (dx: number, dy: number): string => {
  const angle = ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360;
  const dirs = [
    'right',
    'above right',
    'above',
    'above left',
    'left',
    'below left',
    'below',
    'below right',
  ];
  return dirs[Math.round(angle / 45) % 8];
};

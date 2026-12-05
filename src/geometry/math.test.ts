import { describe, expect, it } from 'vitest';
import {
  angleInRange,
  circumcircleOf,
  distPointToArc,
  distPointToSegment,
  intersectPrimitives,
  isCollinear,
  simplifyPolyline,
} from './math';

const v = (x: number, y: number) => ({ x, y });

describe('simplifyPolyline — GĐ12 nét vẽ tự do', () => {
  it('ít hơn 3 điểm → giữ nguyên', () => {
    expect(simplifyPolyline([])).toEqual([]);
    expect(simplifyPolyline([v(0, 0)])).toEqual([v(0, 0)]);
    const two = [v(0, 0), v(1, 1)];
    expect(simplifyPolyline(two)).toEqual(two);
  });

  it('đoạn thẳng nhiều điểm thẳng hàng → còn 2 mút', () => {
    const pts = [v(0, 0), v(0.25, 0.25), v(0.5, 0.5), v(0.75, 0.75), v(1, 1)];
    expect(simplifyPolyline(pts)).toEqual([v(0, 0), v(1, 1)]);
  });

  it('đỉnh nhọn lệch lớn hơn epsilon → được giữ lại', () => {
    const pts = [
      v(0, 0),
      v(0.25, 0.01),
      v(0.5, 0.5),
      v(0.75, -0.01),
      v(1, 0),
    ];
    const out = simplifyPolyline(pts);
    // Mút luôn giữ; đỉnh nhọn lệch 0.5 >> eps phải sống sót.
    expect(out).toContainEqual(v(0, 0));
    expect(out).toContainEqual(v(1, 0));
    expect(out).toContainEqual(v(0.5, 0.5));
  });

  it('epsilon lớn → dẹp hết về 2 mút dù có rung nhẹ', () => {
    const pts = [v(0, 0), v(0.3, 0.005), v(0.6, -0.004), v(1, 0)];
    expect(simplifyPolyline(pts, 0.02)).toEqual([v(0, 0), v(1, 0)]);
  });
});

describe('distPointToSegment', () => {
  it('trong thân đoạn', () => {
    expect(distPointToSegment(v(1, 1), v(0, 0), v(2, 0))).toBe(1);
  });
  it('ngoài mút', () => {
    expect(distPointToSegment(v(5, 0), v(0, 0), v(2, 0))).toBe(3);
  });
});

describe('intersectPrimitives', () => {
  it('segment × segment cắt nhau', () => {
    const pts = intersectPrimitives(
      { kind: 'segment', a: v(-1, 0), b: v(1, 0) },
      { kind: 'segment', a: v(0, -1), b: v(0, 1) },
    );
    expect(pts).toHaveLength(1);
    expect(pts[0]).toEqual(v(0, 0));
  });

  it('segment × segment không chạm', () => {
    const pts = intersectPrimitives(
      { kind: 'segment', a: v(0.5, 0), b: v(2, 0) },
      { kind: 'segment', a: v(0, -1), b: v(0, 1) },
    );
    expect(pts).toHaveLength(0);
  });

  it('song song → rỗng', () => {
    const pts = intersectPrimitives(
      { kind: 'line', a: v(0, 0), b: v(1, 0) },
      { kind: 'line', a: v(0, 1), b: v(1, 1) },
    );
    expect(pts).toHaveLength(0);
  });

  it('ray × circle 2 nghiệm, ray ngắn chỉ 1', () => {
    const circle = { kind: 'circle' as const, c: v(3, 0), r: 1 };
    const full = intersectPrimitives({ kind: 'ray', origin: v(0, 0), through: v(1, 0) }, circle);
    expect(full).toHaveLength(2);
    const short = intersectPrimitives({ kind: 'ray', origin: v(4, 0), through: v(5, 0) }, circle);
    expect(short).toHaveLength(1);
    const away = intersectPrimitives({ kind: 'ray', origin: v(5, 0), through: v(6, 0) }, circle);
    expect(away).toHaveLength(0);
  });

  it('line × arc lọc theo cung', () => {
    const arc = { kind: 'arc' as const, c: v(0, 0), r: 1, from: v(1, 0), through: v(0, 1), to: v(-1, 0) };
    const upper = intersectPrimitives({ kind: 'line', a: v(0, -2), b: v(0, 2) }, arc);
    expect(upper.map((p) => p.y)).toEqual([1]);
  });

  it('circle × circle', () => {
    const pts = intersectPrimitives(
      { kind: 'circle', c: v(0, 0), r: 1 },
      { kind: 'circle', c: v(1, 0), r: 1 },
    );
    expect(pts).toHaveLength(2);
    expect(pts[0].x).toBeCloseTo(0.5);
    expect(pts.every((p) => Math.abs(p.y) > 0)).toBe(true);
  });
});

describe('angleInRange', () => {
  it('cung vượt qua 0', () => {
    expect(angleInRange(0, Math.PI * 1.75, Math.PI * 0.25)).toBe(true);
    expect(angleInRange(Math.PI / 2, Math.PI * 1.75, Math.PI * 0.25)).toBe(false);
    expect(angleInRange(Math.PI, Math.PI * 0.25, Math.PI * 1.75)).toBe(true);
  });
});

describe('distPointToArc', () => {
  const quarter = { c: v(0, 0), r: 1, from: v(1, 0), through: v(0, 1), to: v(-1, 0) };
  it('trên cung', () => {
    expect(distPointToArc(v(0, 1), quarter)).toBeCloseTo(0);
  });
  it('ngoài khoảng cung → khoảng cách tới mút', () => {
    expect(distPointToArc(v(0, -1), quarter)).toBeCloseTo(Math.SQRT2);
  });
});

describe('isCollinear', () => {
  it('3 điểm thẳng hàng', () => {
    expect(isCollinear(v(0, 0), v(1, 1), v(2, 2))).toBe(true);
  });
  it('3 điểm không thẳng hàng', () => {
    expect(isCollinear(v(0, 0), v(1, 1), v(2, 3))).toBe(false);
  });
});

describe('circumcircleOf', () => {
  it('3 điểm thường', () => {
    const cc = circumcircleOf(v(1, 0), v(0, 1), v(-1, 0));
    if (!cc) throw new Error('null');
    expect(cc.c.x).toBeCloseTo(0);
    expect(cc.r).toBeCloseTo(1);
  });
  it('thẳng hàng → null', () => {
    expect(circumcircleOf(v(0, 0), v(1, 0), v(2, 0))).toBeNull();
  });
});

describe('intersectPrimitives — tiếp tuyến × đường tròn (nghiệm kép)', () => {
  it('đường tiếp xúc có sai số số học vẫn cho đúng 1 tiếp điểm', () => {
    // Tiếp tuyến từ P(5,0) tới (O,3): tiếp điểm T = (9/5, 12/5); đường PT tính bằng float.
    const T = v(9 / 5, 12 / 5);
    const P = v(5, 0);
    const pts = intersectPrimitives(
      { kind: 'line', a: P, b: T },
      { kind: 'circle', c: v(0, 0), r: 3 },
    );
    expect(pts).toHaveLength(1);
    expect(pts[0].x).toBeCloseTo(T.x, 6);
    expect(pts[0].y).toBeCloseTo(T.y, 6);
  });

  it('đường cách xa đường tròn vẫn không có giao điểm', () => {
    const pts = intersectPrimitives(
      { kind: 'line', a: v(-5, 3.01), b: v(5, 3.01) },
      { kind: 'circle', c: v(0, 0), r: 3 },
    );
    expect(pts).toHaveLength(0);
  });
});

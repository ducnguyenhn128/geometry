import { describe, expect, it } from 'vitest';
import type { CreationRecord, GeoElementType } from '../engine/types';
import { tangentContactForIndex } from './coordinate';
import { exportTikZ } from './exporter';
import { TikZExportError } from './types';

let uidCounter = 0;
const rec = (
  elType: GeoElementType,
  parentIds: string[] = [],
  params: Record<string, unknown> = {},
  name?: string,
  jxgType?: string,
): CreationRecord => {
  uidCounter += 1;
  return {
    uid: `u${uidCounter}`,
    elType,
    jxgType: jxgType ?? elType,
    parentIds,
    params,
    name,
  };
};

interface FixturePoint {
  uid: string;
  rec: CreationRecord;
  x: number;
  y: number;
}

const freePoint = (name: string, x: number, y: number): FixturePoint => {
  uidCounter += 1;
  const uid = `u${uidCounter}`;
  return {
    uid,
    rec: { uid, elType: 'point', jxgType: 'point', parentIds: [], params: { x, y }, name },
    x,
    y,
  };
};

/** Resolver từ bảng tọa độ tĩnh — mô phỏng board thật cho golden/unit tests. */
const resolverOf = (points: FixturePoint[]) => {
  const map = new Map(points.map((p) => [p.uid, { x: p.x, y: p.y }]));
  return (uid: string): { x: number; y: number } => {
    const p = map.get(uid);
    if (!p) throw new Error(`Thiếu tọa độ fixture cho ${uid}`);
    return p;
  };
};

/** Resolver mở rộng với tọa độ của ĐIỂM DẪN XUẤT (trung điểm, giao điểm…) —
 * board thật cung cấp đủ qua element.X()/Y(), fixture phải tương tự. */
const resolverWith = (
  points: FixturePoint[],
  derived: { rec: CreationRecord; x: number; y: number }[] = [],
) => {
  const base = resolverOf(points);
  const extra = new Map(derived.map((d) => [d.rec.uid, { x: d.x, y: d.y }]));
  return (uid: string): { x: number; y: number } =>
    extra.get(uid) ?? base(uid);
};

const triangle = () => {
  const A = freePoint('A', 0, 0);
  const B = freePoint('B', 4, 0);
  const C = freePoint('C', 1, 3);
  return { A, B, C, points: [A, B, C], resolver: resolverOf([A, B, C]) };
};

describe('exportTikZ — macro mode', () => {
  it('tam giác + đoạn: def trước draw, nhãn heuristic, DrawPoints gộp', () => {
    const { A, B, C, resolver } = triangle();
    const seg = rec('segment', [A.uid, B.uid]);
    const code = exportTikZ([A.rec, B.rec, C.rec, seg], resolver);
    expect(code).toContain('\\tkzDefPoint(0,0){A}');
    expect(code).toContain('\\tkzDefPoint(4,0){B}');
    expect(code).toContain('\\tkzDefPoint(1,3){C}');
    expect(code.indexOf('\\tkzDefPoint')).toBeLessThan(code.indexOf('\\tkzDrawSegment(A,B)'));
    expect(code).toContain('\\tkzDrawPoints(A,B,C)');
    // C ở đỉnh trên → nhãn hướng trên; A trái-dưới → below left
    expect(code).toMatch(/\\tkzLabelPoint\[(above|above right)\]\(C\)\{\$C\$\}/);
    expect(code).toContain('\\tkzLabelPoint[below left](A){$A$}');
    // standalone mặc định
    expect(code.startsWith('\\documentclass[border=5mm]{standalone}')).toBe(true);
    expect(code).toContain('\\usepackage{tkz-euclide}');
  });

  it('chế độ bare: không documentclass, có ghi chú yêu cầu package', () => {
    const { A, resolver } = triangle();
    const code = exportTikZ([A.rec], resolver, { standalone: false });
    expect(code).not.toContain('documentclass');
    expect(code).toContain('Yêu cầu');
    expect(code).toContain('\\begin{tikzpicture}');
  });

  it('scale nhân trực tiếp vào tọa độ', () => {
    const { points, resolver } = triangle();
    const code = exportTikZ(points.map((p) => p.rec), resolver, { scale: 2 });
    expect(code).toContain('\\tkzDefPoint(8,0){B}');
    expect(code).toContain('\\tkzDefPoint(2,6){C}');
  });

  it('trung điểm: DefMidPoint + GetPoint và nằm trong DrawPoints', () => {
    const { A, B, points } = triangle();
    const M = rec('midpoint', [A.uid, B.uid], {}, 'M');
    const code = exportTikZ(
      [...points.map((p) => p.rec), M],
      resolverWith(points, [{ rec: M, x: 2, y: 0 }]),
    );
    expect(code).toContain('\\tkzDefMidPoint(A,B)');
    expect(code).toContain('\\tkzGetPoint{M}');
    expect(code).toContain('\\tkzDrawPoints(A,B,C,M)');
  });

  it('trung trực: orthogonal=through qua tên trung điểm', () => {
    const { A, B, points } = triangle();
    const M = rec('midpoint', [A.uid, B.uid], {}, 'M');
    const pb = rec('perpbisector', [A.uid, B.uid], { midpointUid: M.uid }, undefined, 'perpendicular');
    const code = exportTikZ(
      [...points.map((p) => p.rec), M, pb],
      resolverWith(points, [{ rec: M, x: 2, y: 0 }]),
    );
    expect(code).toContain('\\tkzDefLine[orthogonal=through M](A,B)');
    expect(code).toMatch(/\\tkzGetPoint\{gdH\d+\}/);
    expect(code).toMatch(/\\tkzDrawLine\(M,gdH\d+\)/);
  });

  it('chân đường cao (role altitude-foot) → projection onto cạnh', () => {
    const { A, B, C, points } = triangle();
    const sideBC = rec('segment', [B.uid, C.uid]);
    const H = rec(
      'intersection',
      [A.uid, sideBC.uid],
      { role: 'altitude-foot' },
      'H',
      'intersection',
    );
    const altSeg = rec('segment', [A.uid, H.uid], { role: 'altitude' });
    const code = exportTikZ(
      [...points.map((p) => p.rec), sideBC, H, altSeg],
      // H = chân vuông góc từ A(0,0) xuống BC: (2,2)
      resolverWith(points, [{ rec: H, x: 2, y: 2 }]),
    );
    expect(code).toContain('\\tkzDefPointBy[projection=onto B--C](A)');
    expect(code).toContain('\\tkzGetPoint{H}');
    expect(code).toContain('\\tkzDrawSegment(A,H)');
  });

  it('giao LL dùng InterLL (bỏ qua index); LC chọn First/Second theo index', () => {
    const P = freePoint('P', 0, 0);
    const Q = freePoint('Q', 4, 0);
    const R = freePoint('R', 2, -3);
    const S = freePoint('S', 2, 5);
    const hLine = rec('segment', [P.uid, Q.uid]);
    const vLine = rec('segment', [R.uid, S.uid]);
    const I1 = rec('intersection', [hLine.uid, vLine.uid], { index: 0 }, 'I', 'intersection');
    const O = freePoint('O', 0, 0);
    const circ = rec('circle', [O.uid, Q.uid]); // tâm O r=4
    const X1 = rec('intersection', [vLine.uid, circ.uid], { index: 0 }, 'X', 'intersection');
    const X2 = rec('intersection', [vLine.uid, circ.uid], { index: 1 }, 'Y', 'intersection');
    const pts = [P, Q, R, S, O];
    const code = exportTikZ(
      [...pts.map((p) => p.rec), hLine, vLine, I1, circ, X1, X2],
      resolverWith(pts, [
        { rec: I1, x: 2, y: 0 },
        { rec: X1, x: 2, y: Math.sqrt(12) },
        { rec: X2, x: 2, y: -Math.sqrt(12) },
      ]),
    );
    expect(code).toContain('\\tkzInterLL');
    expect(code).toMatch(/\\tkzInterLL[\s\S]*?\\tkzGetPoint\{I\}/);
    expect(code).toContain('\\tkzInterLC');
    expect(code).toContain('\\tkzGetFirstPoint{X}');
    expect(code).toContain('\\tkzGetSecondPoint{Y}');
  });

  it('tiếp tuyến ngoài: GetPoints 2 tiếp điểm, index 0/1 chọn đúng nhánh', () => {
    const { A, points } = triangle();
    const O = freePoint('O', 0, 0);
    const P = freePoint('P', 5, 1);
    const circ = rec('circle', [O.uid, A.uid]);
    const t0 = rec('tangent', [circ.uid, P.uid], { index: 0 }, undefined, 'tangentto');
    const t1 = rec('tangent', [circ.uid, P.uid], { index: 1 }, undefined, 'tangentto');
    const code = exportTikZ(
      [...points.map((p) => p.rec), O.rec, P.rec, circ, t0, t1],
      resolverOf([...points, O, P]),
    );
    expect(code).toMatch(/\\tkzDefLine\[tangent from=P\]\(O,A\)/);
    expect(code).toMatch(/\\tkzGetPoints\{gdH\d+\}\{gdH\d+\}/);
    const draws = code.match(/\\tkzDrawLine\(P,gdH\d+\)/g) ?? [];
    expect(draws.length).toBe(2);
    // hai nhánh phải dùng HAI helper khác nhau
    expect(draws[0]).not.toBe(draws[1]);
    // chỉ dựng tiếp điểm MỘT lần cho cả 2 tiếp tuyến
    expect(code.match(/tangent from=P/g)).toHaveLength(1);
    // index 0 (JSXGraph) = điểm THỨ HAI của \tkzGetPoints (đối chiếu tkz 5.13c)
    const [, first, second] = code.match(/\\tkzGetPoints\{(gdH\d+)\}\{(gdH\d+)\}/)!;
    expect(draws[0]).toBe(`\\tkzDrawLine(P,${second})`);
    expect(draws[1]).toBe(`\\tkzDrawLine(P,${first})`);
  });

  it('tiếp tuyến tại điểm trên vòng: tangent at + DrawLine', () => {
    const { points } = triangle();
    const O = freePoint('O', 0, 0);
    const G = freePoint('G', 2, 0);
    const circ = rec('circle', [O.uid, G.uid]);
    const tan = rec('tangent', [circ.uid, G.uid], {}, undefined, 'tangent');
    const code = exportTikZ(
      [...points.map((p) => p.rec), O.rec, G.rec, circ, tan],
      resolverOf([...points, O, G]),
    );
    expect(code).toContain('\\tkzDefLine[tangent at=G](O)');
    expect(code).toMatch(/\\tkzDrawLine\(G,gdH\d+\)/);
  });

  it('giao tiếp tuyến × chính đường tròn = tiếp điểm helper, không dùng InterLC', () => {
    const { A, points } = triangle();
    const O = freePoint('O', 0, 0);
    const P = freePoint('P', 5, 1);
    const circ = rec('circle', [O.uid, A.uid]);
    const t0 = rec('tangent', [circ.uid, P.uid], { index: 0 }, undefined, 'tangentto');
    const T = rec('intersection', [t0.uid, circ.uid], { index: 0 }, 'T');
    const code = exportTikZ(
      [...points.map((p) => p.rec), O.rec, P.rec, circ, t0, T],
      resolverWith([...points, O, P], [{ rec: T, x: 0.5, y: 0.5 }]),
    );
    expect(code).not.toContain('tkzInterLC');
    const line = code.match(/\\tkzDrawLine\(P,(gdH\d+)\)/);
    expect(line).not.toBeNull();
    expect(code).toContain(`\\coordinate (T) at (${line![1]});`);
  });

  it('ngoại tiếp: DefCircle[circum] + First=tâm Second=đỉnh', () => {
    const { A, B, C, points, resolver } = triangle();
    const cc = rec('circle', [A.uid, B.uid, C.uid], {}, undefined, 'circumcircle');
    const code = exportTikZ([...points.map((p) => p.rec), cc], resolver);
    expect(code).toContain('\\tkzDefCircle[circum](A,B,C)');
    expect(code).toContain('\\tkzGetFirstPoint{gdH1}');
    expect(code).toContain('\\tkzGetSecondPoint{gdH2}');
    expect(code).toContain('\\tkzDrawCircle(gdH1,gdH2)');
  });

  it('cung 3 điểm: helper tâm + thứ tự towards đi qua điểm giữa', () => {
    // S=(2,0), M=(0,2), E=(-2,0) trên tròn tâm gốc — CCW từ S qua M tới E
    const S = freePoint('S', 2, 0);
    const M = freePoint('M', 0, 2);
    const E = freePoint('E', -2, 0);
    const arc = rec('arc', [S.uid, M.uid, E.uid], {}, undefined, 'circumcirclearc');
    const code = exportTikZ([S.rec, M.rec, E.rec, arc], resolverOf([S, M, E]));
    expect(code).toMatch(/\\tkzDefPoint\(0,0\)\{gdH1\}/);
    expect(code).toContain('\\tkzDrawArc(gdH1,S)(E)');
  });

  it('đo độ dài/góc + tick chỉ xuất khi measurements bật', () => {
    const { A, B, C, points, resolver } = triangle();
    const seg = rec('segment', [A.uid, B.uid]);
    const ang = rec('angle', [A.uid, B.uid, C.uid]);
    const mLen = rec('measurement', [seg.uid], { kind: 'length' }, undefined, 'text');
    const mAng = rec(
      'measurement',
      [ang.uid],
      { kind: 'angle', armUids: [A.uid, B.uid, C.uid] },
      undefined,
      'text',
    );
    const tick = rec('tickmark', [seg.uid], { count: 2 }, undefined, 'curve');

    const on = exportTikZ(
      [...points.map((p) => p.rec), seg, ang, mLen, mAng, tick],
      resolver,
    );
    expect(on).toContain('\\tkzLabelSegment[pos=.5,below](A,B){$4$}');
    expect(on).toMatch(/\\tkzLabelAngle\[pos=.7\]\(A,B,C\)\{\$\d+(\.\d+)?\^\{\\circ\}\$\}/);
    expect(on).toContain('\\tkzMarkSegments[mark=||,size=.3](A,B)');

    const off = exportTikZ(
      [...points.map((p) => p.rec), seg, ang, mLen, mAng, tick],
      resolver,
      { measurements: false },
    );
    expect(off).not.toContain('\\tkzLabelSegment');
    expect(off).not.toContain('\\tkzLabelAngle');
    expect(off).not.toContain('\\tkzMarkSegments');
  });

  it('GĐ13: văn bản tự do KHÔNG xuất ra TikZ (số đo vẫn xuất)', () => {
    const { A, points, resolver } = triangle();
    const seg = rec('segment', [A.uid, points[1].uid]);
    const mLen = rec('measurement', [seg.uid], { kind: 'length' }, undefined, 'text');
    const tx = rec(
      'text',
      [],
      { x: -2, y: -2, content: 'Diện tích a_b = 50%\ndòng hai' },
      undefined,
      'text',
    );
    for (const mode of ['macro', 'coordinate'] as const) {
      const code = exportTikZ([...points.map((p) => p.rec), A.rec, seg, mLen, tx], resolver, {
        mode,
      });
      expect(code).not.toContain('Diện tích');
      expect(code).not.toContain('dòng hai');
      expect(code).not.toContain('anchor=west');
    }
  });

  it('điểm ẩn: không DrawPoints nhưng vẫn định nghĩa nếu bị tham chiếu', () => {
    const { A, points } = triangle();
    const hidden = freePoint('H9', 9, 9);
    hidden.rec.params.style = { visible: false };
    const seg = rec('segment', [hidden.uid, A.uid]);
    const code = exportTikZ(
      [...points.map((p) => p.rec), hidden.rec, seg],
      resolverOf([...points, hidden]),
    );
    expect(code).toContain('\\tkzDefPoint(9,9){H9}');
    expect(code).not.toMatch(/\\tkzDrawPoints\([^)]*H9/);
    expect(code).toContain('\\tkzDrawSegment(H9,A)');
  });

  it('comments bật/tắt khối % --- theo TYPE_LABELS_VI', () => {
    const { A, B, points, resolver } = triangle();
    const seg = rec('segment', [A.uid, B.uid]);
    const withComments = exportTikZ(
      [...points.map((p) => p.rec), seg],
      resolver,
    );
    expect(withComments).toContain('% --- Điểm A');
    expect(withComments).toContain('% --- Đoạn thẳng');
    const noComments = exportTikZ(
      [...points.map((p) => p.rec), seg],
      resolver,
      { comments: false },
    );
    expect(noComments).not.toContain('% ---');
  });

  it('lỗi thân thiện: records rỗng / thiếu cha', () => {
    const { resolver } = triangle();
    expect(() => exportTikZ([], resolver)).toThrow(TikZExportError);
    const orphan = rec('segment', ['u-khong-ton-tai', 'x']);
    expect(() =>
      exportTikZ([orphan], resolver),
    ).toThrow(TikZExportError);
  });

  it('coordinate mode: \\coordinate + \\draw thuần, không dính tkz', () => {
    const { A, B, points, resolver } = triangle();
    const seg = rec('segment', [A.uid, B.uid]);
    const code = exportTikZ(
      [...points.map((p) => p.rec), seg],
      resolver,
      { mode: 'coordinate' },
    );
    expect(code).toContain('\\coordinate (A) at (0,0);');
    expect(code).toContain('\\coordinate (B) at (4,0);');
    expect(code).toContain('\\draw (A) -- (B);');
    expect(code).toContain('\\fill (A) circle (1.6pt);');
    expect(code).toMatch(/\\node\[[a-z ]+\] at \(.*\) \{\$C\$\};/);
    expect(code).not.toContain('tkz');
    // standalone coordinate không cần tkz-euclide
    expect(code).not.toContain('tkz-euclide');
  });
});

describe('GĐ10 tô màu đa giác — fillColor luôn xuất kể cả hex theme', () => {
  const filledTriangle = (style: Record<string, unknown>) => {
    const { A, B, C, points, resolver } = triangle();
    const poly = rec('polygon', [A.uid, B.uid, C.uid], style ? { style } : {});
    return {
      code: exportTikZ([...points.map((p) => p.rec), poly], resolver),
      codeCoord: exportTikZ([...points.map((p) => p.rec), poly], resolver, {
        mode: 'coordinate',
      }),
    };
  };

  it('macro: fillColor hex theme #2563eb vẫn \\definecolor + fill=gdcN', () => {
    const { code } = filledTriangle({ fillColor: '#2563eb', fillOpacity: 0.25 });
    expect(code).toContain('\\definecolor{gdc1}{RGB}{37,99,235}');
    expect(code).toMatch(/\\tkzDrawPolygon\[fill=gdc1,fill opacity=0\.25\]\(A,B,C\)/);
  });

  it('macro: fillColor custom + chỉ opacity cũng xuất đúng', () => {
    const { code } = filledTriangle({ fillOpacity: 0.12 });
    expect(code).toMatch(/\\tkzDrawPolygon\[fill opacity=0\.12\]\(A,B,C\)/);
  });

  it('macro: polygon không style thì KHÔNG có tùy chọn fill (giữ hành vi cũ)', () => {
    const { code } = filledTriangle({});
    expect(code).toMatch(/\\tkzDrawPolygon\(A,B,C\)/);
    expect(code).not.toContain('definecolor');
  });

  it('coordinate: fillColor theme-hex dùng gdcN chứ không rơi về blue!20', () => {
    const { codeCoord } = filledTriangle({ fillColor: '#2563eb', fillOpacity: 0.25 });
    expect(codeCoord).toContain('\\definecolor{gdc1}{RGB}{37,99,235}');
    expect(codeCoord).toMatch(/\\draw\[fill=gdc1,fill opacity=0\.25\] \(A\) -- \(B\) -- \(C\) -- cycle;/);
    expect(codeCoord).not.toContain('blue!20');
  });

  it('regression: strokeColor hex theme vẫn bị suppression như trước', () => {
    const { A, B, points, resolver } = triangle();
    const seg = rec('segment', [A.uid, B.uid], { style: { strokeColor: '#2563eb' } });
    const code = exportTikZ([...points.map((p) => p.rec), seg], resolver);
    expect(code).toContain('\\tkzDrawSegment(A,B)');
    expect(code).not.toContain('definecolor');
    expect(code).not.toContain('[color=');
  });
});

describe('GĐ12 nét vẽ tự do — TikZ bỏ qua elType stroke ở cả hai mode', () => {
  const strokeRec = rec('stroke', [], {
    pts: [0, 0, 1.5, 2.25, 3, 1],
  });

  it('macro mode: có stroke = không stroke (byte-identical)', () => {
    const { points, resolver } = triangle();
    const without = exportTikZ(points.map((p) => p.rec), resolver);
    const withStroke = exportTikZ([...points.map((p) => p.rec), strokeRec], resolver);
    expect(withStroke).toBe(without);
  });

  it('coordinate mode: có stroke = không stroke (byte-identical)', () => {
    const { A, B, points, resolver } = triangle();
    const base = [...points.map((p) => p.rec), rec('segment', [A.uid, B.uid])];
    expect(
      exportTikZ([...base, strokeRec], resolver, { mode: 'coordinate', standalone: false }),
    ).toBe(exportTikZ(base, resolver, { mode: 'coordinate', standalone: false }));
  });
});

describe('exportTikZ — coordinate mode: đường vô hạn phủ hết hình', () => {
  it('đường thẳng đi qua cả 2 điểm định nghĩa dù hình rộng (trước đây cụt ±8)', () => {
    const D = freePoint('D', -20, 1);
    const E = freePoint('E', 25, -3);
    const line = rec('line', [D.uid, E.uid]);
    const code = exportTikZ([D.rec, E.rec, line], resolverOf([D, E]), {
      mode: 'coordinate',
      standalone: false,
    });
    const m = code.match(/\\draw \((-?[\d.]+),(-?[\d.]+)\) -- \((-?[\d.]+),(-?[\d.]+)\);/);
    expect(m).not.toBeNull();
    const xs = [Number(m![1]), Number(m![3])].sort((a, b) => a - b);
    expect(xs[0]).toBeLessThan(-20);
    expect(xs[1]).toBeGreaterThan(25);
  });

  it('vuông góc với đường song song: hướng lấy đệ quy đúng', () => {
    const A = freePoint('A', 0, 0);
    const B = freePoint('B', 4, 0);
    const C = freePoint('C', 1, 3);
    const D = freePoint('D', 2, -2);
    const ab = rec('line', [A.uid, B.uid]);
    const par = rec('parallel', [ab.uid, C.uid]); // song song AB qua C (nằm ngang)
    const perp = rec('perpendicular', [par.uid, D.uid]); // ⟂ đường ngang qua D → thẳng đứng x=2
    const code = exportTikZ(
      [A.rec, B.rec, C.rec, D.rec, ab, par, perp],
      resolverOf([A, B, C, D]),
      { mode: 'coordinate', standalone: false },
    );
    const draws = [...code.matchAll(/\\draw \((-?[\d.]+),(-?[\d.]+)\) -- \((-?[\d.]+),(-?[\d.]+)\);/g)];
    const vertical = draws.find((d) => Number(d[1]) === 2 && Number(d[3]) === 2);
    expect(vertical).toBeDefined();
  });
});

describe('tangentContactForIndex — khớp thứ tự nghiệm của JSXGraph', () => {
  it('số liệu đối chiếu thật: index 0 là tiếp điểm phía trên, index 1 trùng B', () => {
    // Hình báo lỗi: (A qua B), C nằm trên tiếp tuyến tại B. JSXGraph cho
    // index0 = (-1.8858, 6.7113), index1 = (-1.6437, -2.5236) ≈ B.
    const c = { x: -3.9564, y: 2.0364 };
    const r = Math.hypot(-1.6436 - c.x, -2.5236 - c.y);
    const e = { x: 7.9635, y: 2.3489 };
    const t0 = tangentContactForIndex(c, r, e, 0);
    const t1 = tangentContactForIndex(c, r, e, 1);
    expect(t0.x).toBeCloseTo(-1.8858, 3);
    expect(t0.y).toBeCloseTo(6.7113, 3);
    expect(t1.x).toBeCloseTo(-1.6437, 3);
    expect(t1.y).toBeCloseTo(-2.5236, 3);
  });
});

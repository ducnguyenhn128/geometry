import type { CreationRecord } from '../../src/engine/types';

/**
 * Bộ 15 hình mẫu golden (planGD4.md §4) — builder mini TÍNH SỐ tọa độ dẫn xuất
 * giống factory nên resolver luôn nhất quán với records.
 */
export interface ShapeFixture {
  id: string;
  records: CreationRecord[];
  coords: Map<string, { x: number; y: number }>;
}

let counter = 0;
const nextUid = (): string => {
  counter += 1;
  return `f${counter}`;
};

interface Pt {
  x: number;
  y: number;
}

class Builder {
  records: CreationRecord[] = [];
  coords = new Map<string, Pt>();

  push(
    rec: Omit<CreationRecord, 'uid'> & { uid?: string },
    coord?: Pt,
  ): CreationRecord {
    const uid = rec.uid ?? nextUid();
    const full = { ...rec, uid } as CreationRecord;
    this.records.push(full);
    if (coord) this.coords.set(uid, coord);
    return full;
  }

  point(name: string, x: number, y: number): CreationRecord {
    return this.push(
      { elType: 'point', jxgType: 'point', parentIds: [], params: { x, y }, name },
      { x, y },
    );
  }

  segment(a: CreationRecord, b: CreationRecord, style?: Record<string, unknown>): CreationRecord {
    return this.push({
      elType: 'segment',
      jxgType: 'segment',
      parentIds: [a.uid, b.uid],
      params: style ? { style } : {},
    });
  }

  midpoint(a: CreationRecord, b: CreationRecord, name: string): CreationRecord {
    const ca = this.coords.get(a.uid)!;
    const cb = this.coords.get(b.uid)!;
    return this.push(
      {
        elType: 'midpoint',
        jxgType: 'midpoint',
        parentIds: [a.uid, b.uid],
        params: {},
        name,
      },
      { x: (ca.x + cb.x) / 2, y: (ca.y + cb.y) / 2 },
    );
  }

  /** Chân đường cao từ vertex xuống CẠNH là segment side (parentIds [vertex, side]). */
  altitudeFoot(vertex: CreationRecord, side: CreationRecord, name: string): CreationRecord {
    const v = this.coords.get(vertex.uid)!;
    const a = this.coords.get(side.parentIds[0])!;
    const b = this.coords.get(side.parentIds[1])!;
    const abx = b.x - a.x;
    const aby = b.y - a.y;
    const t = ((v.x - a.x) * abx + (v.y - a.y) * aby) / (abx * abx + aby * aby);
    const foot = { x: a.x + t * abx, y: a.y + t * aby };
    return this.push(
      {
        elType: 'intersection',
        jxgType: 'intersection',
        parentIds: [vertex.uid, side.uid],
        params: { role: 'altitude-foot' },
        name,
      },
      foot,
    );
  }

  altitudeSegment(vertex: CreationRecord, foot: CreationRecord): CreationRecord {
    return this.push({
      elType: 'segment',
      jxgType: 'segment',
      parentIds: [vertex.uid, foot.uid],
      params: { role: 'altitude' },
    });
  }

  perpbisector(a: CreationRecord, b: CreationRecord, midName: string): void {
    const m = this.midpoint(a, b, midName);
    this.push({
      elType: 'perpbisector',
      jxgType: 'perpendicular',
      parentIds: [a.uid, b.uid],
      params: { midpointUid: m.uid },
    });
  }

  bisector(s: CreationRecord, v: CreationRecord, e: CreationRecord): void {
    this.push({ elType: 'bisector', jxgType: 'bisector', parentIds: [s.uid, v.uid, e.uid], params: {} });
  }

  perpendicular(side: CreationRecord, p: CreationRecord): void {
    this.push({ elType: 'perpendicular', jxgType: 'perpendicular', parentIds: [side.uid, p.uid], params: {} });
  }

  parallel(side: CreationRecord, p: CreationRecord): void {
    this.push({ elType: 'parallel', jxgType: 'parallel', parentIds: [side.uid, p.uid], params: {} });
  }

  circleCenterPoint(o: CreationRecord, bound: CreationRecord): CreationRecord {
    return this.push({ elType: 'circle', jxgType: 'circle', parentIds: [o.uid, bound.uid], params: {} });
  }

  circumcircle(a: CreationRecord, b: CreationRecord, c: CreationRecord): CreationRecord {
    return this.push({ elType: 'circle', jxgType: 'circumcircle', parentIds: [a.uid, b.uid, c.uid], params: {} });
  }

  arc(s: CreationRecord, through: CreationRecord, e: CreationRecord): CreationRecord {
    return this.push({
      elType: 'arc',
      jxgType: 'circumcirclearc',
      parentIds: [s.uid, through.uid, e.uid],
      params: {},
    });
  }

  polygon(points: CreationRecord[], style?: Record<string, unknown>): void {
    this.push({
      elType: 'polygon',
      jxgType: 'polygon',
      parentIds: points.map((p) => p.uid),
      params: style ? { style } : {},
    });
  }

  angle(s: CreationRecord, v: CreationRecord, e: CreationRecord): CreationRecord {
    return this.push({ elType: 'angle', jxgType: 'angle', parentIds: [s.uid, v.uid, e.uid], params: {} });
  }

  /** GĐ8: dấu góc vuông có params.role — nhánh export \tkzMarkRightAngle / ô vuông. */
  rightAngle(s: CreationRecord, v: CreationRecord, e: CreationRecord): void {
    this.push({
      elType: 'angle',
      jxgType: 'angle',
      parentIds: [s.uid, v.uid, e.uid],
      params: { role: 'right-angle' },
    });
  }

  lengthMeas(seg: CreationRecord): void {
    this.push({ elType: 'measurement', jxgType: 'text', parentIds: [seg.uid], params: { kind: 'length' } });
  }

  angleMeas(ang: CreationRecord, s: CreationRecord, v: CreationRecord, e: CreationRecord): void {
    this.push({
      elType: 'measurement',
      jxgType: 'text',
      parentIds: [ang.uid],
      params: { kind: 'angle', armUids: [s.uid, v.uid, e.uid] },
    });
  }

  tick(seg: CreationRecord, n: number): void {
    this.push({ elType: 'tickmark', jxgType: 'curve', parentIds: [seg.uid], params: { count: n } });
  }

  text(x: number, y: number, content: string): void {
    this.push({ elType: 'text', jxgType: 'text', parentIds: [], params: { x, y, content } });
  }

  glider(name: string, x: number, y: number, on: CreationRecord): CreationRecord {
    return this.push(
      { elType: 'glider', jxgType: 'glider', parentIds: [on.uid], params: { x, y }, name },
      { x, y },
    );
  }

  tangentOn(circle: CreationRecord, p: CreationRecord): void {
    this.push({ elType: 'tangent', jxgType: 'tangent', parentIds: [circle.uid, p.uid], params: {} });
  }

  tangentFrom(circle: CreationRecord, e: CreationRecord, index: number): void {
    this.push({
      elType: 'tangent',
      jxgType: 'tangentto',
      parentIds: [circle.uid, e.uid],
      params: { index },
    });
  }

  /** Tam giác chuẩn A(0,0) B(4,0) C(1,3) kèm 3 cạnh. */
  triangle(): { A: CreationRecord; B: CreationRecord; C: CreationRecord } {
    const A = this.point('A', 0, 0);
    const B = this.point('B', 4, 0);
    const C = this.point('C', 1, 3);
    this.segment(A, B);
    this.segment(B, C);
    this.segment(C, A);
    return { A, B, C };
  }
}

export type ShapeDef = (b: Builder) => void;

export const SHAPES: Record<string, ShapeDef> = {
  '01-tam-giac': (b) => {
    b.triangle();
  },

  '02-duong-cao': (b) => {
    const { A, B, C } = b.triangle();
    // cạnh BC làm chân dựng: cần segment BC riêng → lấy record cuối cùng khớp
    const sideBC = b.segment(B, C);
    const hA = b.altitudeFoot(A, sideBC, 'H');
    b.altitudeSegment(A, hA);
  },

  '03-trung-truc': (b) => {
    const { A, B } = b.triangle();
    b.perpbisector(A, B, 'M');
  },

  '04-trung-diem': (b) => {
    const { B, C } = b.triangle();
    b.midpoint(B, C, 'M');
  },

  '05-phan-giac': (b) => {
    const { A, B, C } = b.triangle();
    b.bisector(A, B, C);
  },

  '06-song-song': (b) => {
    const { A, B, C } = b.triangle();
    const ab = b.segment(A, B); // bản ghi cạnh AB thứ hai — tham chiếu cho parallel
    b.parallel(ab, C);
  },

  '07-vuong-goc': (b) => {
    const { A, B, C } = b.triangle();
    const bc = b.segment(B, C);
    b.perpendicular(bc, A);
  },

  '08-tiep-tuyen-tren-vong': (b) => {
    const O = b.point('O', 0, 0);
    const P = b.point('P', 2, 0);
    const G = b.point('G', 0, 2);
    const c = b.circleCenterPoint(O, P);
    b.tangentOn(c, G);
  },

  '09-tiep-tuyen-ngoai': (b) => {
    const O = b.point('O', 0, 0);
    const P = b.point('P', 2, 0);
    const E = b.point('E', 5, 1);
    const c = b.circleCenterPoint(O, P);
    b.tangentFrom(c, E, 0);
    b.tangentFrom(c, E, 1);
  },

  '10-duong-tron': (b) => {
    const O = b.point('O', 0, 0);
    const P = b.point('P', 2, 0);
    b.circleCenterPoint(O, P);
  },

  '11-ngoai-tiep': (b) => {
    const { A, B, C } = b.triangle();
    b.circumcircle(A, B, C);
  },

  '12-cung-3-diem': (b) => {
    const S = b.point('S', 2, 0);
    const M = b.point('M', 0, 2);
    const E = b.point('E', -2, 0);
    b.arc(S, M, E);
  },

  '13-tu-giac': (b) => {
    const D = b.point('D', 0, 0);
    const E = b.point('E', 4, 0);
    const F = b.point('F', 4, 3);
    const G = b.point('G', 0, 2);
    b.polygon([D, E, F, G], { fillColor: '#ff0000', fillOpacity: 0.3 });
  },

  '14-goc-do-tick-text': (b) => {
    const { A, B, C } = b.triangle();
    const ang = b.angle(A, B, C);
    b.angleMeas(ang, A, B, C);
    const bc = b.segment(B, C);
    b.lengthMeas(bc);
    b.tick(bc, 2);
    b.text(-1, -1.5, 'Hình mẫu GeoDraw');
  },

  '15-full-matrix': (b) => {
    const { A, B, C } = b.triangle();
    const bc = b.segment(B, C);
    const hA = b.altitudeFoot(A, bc, 'H');
    b.altitudeSegment(A, hA);
    b.perpbisector(A, B, 'M');
    b.bisector(A, B, C);
    const ab = b.segment(A, B);
    b.parallel(ab, C);
    b.circumcircle(A, B, C);
    const O = b.point('O', 6, 0);
    const P = b.point('P', 8, 0);
    const circ = b.circleCenterPoint(O, P);
    const G = b.glider('W', 7, 2, circ);
    void G;
    const E = b.point('E', 10, 1);
    b.tangentFrom(circ, E, 0);
    b.tangentFrom(circ, E, 1);
    const S = b.point('S', 12, 0);
    const N = b.point('N', 14, 2);
    const F = b.point('F', 16, 0);
    // cung qua 3 điểm trên đường tròn tâm (14,0) bán kính 2
    b.arc(S, N, F);
  },

  '16-dau-vuong': (b) => {
    // Tam giác vuông tại A: B=(0,0), C=(6,0), A=(2, 2√2) — AB·AC = 0 chính xác.
    const B = b.point('B', 0, 0);
    const C = b.point('C', 6, 0);
    const A = b.point('A', 2, 2 * Math.sqrt(2));
    b.segment(A, B);
    b.segment(B, C);
    b.segment(C, A);
    // Nhánh role='right-angle' tại đỉnh A.
    b.rightAngle(B, A, C);
    // Nhánh auto (params rỗng nhưng góc thực = 90°) tại chân đường cao H=(2,0).
    const bc = b.segment(B, C);
    const hA = b.altitudeFoot(A, bc, 'H');
    b.altitudeSegment(A, hA);
    b.angle(A, hA, C);
  },

  '17-da-giac-to-mau': (b) => {
    // GĐ10: tô màu toàn bộ diện tích — màu custom và cả hex theme (bypass
    // suppression DEFAULT_COLORS cho fillColor).
    const P = b.point('P', 0, 0);
    const Q = b.point('Q', 4, 0);
    const R = b.point('R', 3, 3);
    b.polygon([P, Q, R], { fillColor: '#16a34a', fillOpacity: 0.35 });
    const S = b.point('S', 6, 0);
    const T = b.point('T', 9, 1);
    const U = b.point('U', 8, 4);
    b.polygon([S, T, U], { fillColor: '#2563eb', fillOpacity: 0.25 });
  },

  '18-text-ky-hieu': (b) => {
    // GĐ11: text chứa ký hiệu toán Unicode → exporter phải map sang macro LaTeX.
    const { A, B, C } = b.triangle();
    void A;
    void B;
    void C;
    b.text(0, -1, '△ABC ∽ △DEF');
    b.text(0, -1.8, '∠B = 45°');
    b.text(0, -2.6, 'AB ⊥ CD và AB ∥ EF');
    b.text(0, -3.4, '⌒AB ≅ ⊙O');
  },
};

export const buildShape = (id: string): ShapeFixture => {
  counter = 0;
  const b = new Builder();
  SHAPES[id](b);
  return { id, records: b.records, coords: b.coords };
};

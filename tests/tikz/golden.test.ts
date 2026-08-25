import { describe, expect, it } from 'vitest';
import { resolve } from 'node:path';
import { exportTikZ } from '../../src/tikz/exporter';
import type { PointResolver } from '../../src/tikz/types';
import { SHAPES, buildShape } from './fixtures';

const GOLDEN_DIR = resolve(import.meta.dirname, 'golden');
const SHAPE_IDS = Object.keys(SHAPES);

const resolverOf = (coords: Map<string, { x: number; y: number }>): PointResolver => {
  return (uid) => {
    const p = coords.get(uid);
    if (!p) throw new Error(`Fixture thiếu tọa độ ${uid}`);
    return p;
  };
};

describe('golden-file TikZ export — 18 hình mẫu × 2 chế độ', () => {
  it('đủ 18 hình mẫu khai báo', () => {
    expect(SHAPE_IDS.length).toBe(18);
  });

  for (const id of SHAPE_IDS) {
    it(`${id} · macro`, () => {
      const shape = buildShape(id);
      const code = exportTikZ(shape.records, resolverOf(shape.coords), {
        mode: 'macro',
      });
      expect(code).toMatchFileSnapshot(resolve(GOLDEN_DIR, `${id}.macro.tex`));
    });

    it(`${id} · coordinate`, () => {
      const shape = buildShape(id);
      const code = exportTikZ(shape.records, resolverOf(shape.coords), {
        mode: 'coordinate',
      });
      expect(code).toMatchFileSnapshot(resolve(GOLDEN_DIR, `${id}.coord.tex`));
    });
  }

  it('mọi hình macro không chứa ký tự cấm trong tên điểm', () => {
    for (const id of SHAPE_IDS) {
      const shape = buildShape(id);
      for (const rec of shape.records) {
        if (rec.name) {
          expect(rec.name).toMatch(/^[A-Za-z0-9]+$/);
        }
      }
    }
  });
});

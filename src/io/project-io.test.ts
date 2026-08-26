import { describe, expect, it } from 'vitest';
import type { CreationRecord } from '../engine/types';
import {
  ProjectLoadError,
  parseProjectFile,
  projectFileName,
  serializeProject,
} from './project-io';

const rec = (uid: string): CreationRecord => ({
  uid,
  elType: 'point',
  jxgType: 'point',
  parentIds: [],
  params: {},
});

describe('parseProjectFile', () => {
  it('nhận tệp hợp lệ', () => {
    const text = JSON.stringify({
      app: 'geodraw',
      version: 1,
      savedAt: '2026-08-23T00:00:00Z',
      records: [rec('u1'), rec('u2')],
    });
    const project = parseProjectFile(text);
    expect(project.app).toBe('geodraw');
    expect(project.version).toBe(1);
    expect(project.records).toHaveLength(2);
  });

  it('từ chối JSON hỏng', () => {
    expect(() => parseProjectFile('{không phải json')).toThrow(ProjectLoadError);
    expect(() => parseProjectFile('42')).toThrow(ProjectLoadError);
  });

  it('từ chối sai app/version hoặc thiếu records', () => {
    const wrongApp = JSON.stringify({ app: 'other', version: 1, records: [] });
    const wrongVer = JSON.stringify({ app: 'geodraw', version: 99, records: [] });
    const missing = JSON.stringify({ app: 'geodraw', version: 1 });
    for (const text of [wrongApp, wrongVer, missing]) {
      expect(() => parseProjectFile(text)).toThrow(ProjectLoadError);
    }
  });

  it('từ chối elType lạ và uid trùng', () => {
    const alien = {
      app: 'geodraw',
      version: 1,
      records: [
        { uid: 'x', elType: 'alien', jxgType: 'point', parentIds: [], params: {} },
      ],
    };
    expect(() => parseProjectFile(JSON.stringify(alien))).toThrow(/elType/);

    const dup = { app: 'geodraw', version: 1, records: [rec('d'), rec('d')] };
    expect(() => parseProjectFile(JSON.stringify(dup))).toThrow(/trùng uid/);
  });

  it('serialize → parse round-trip giữ nguyên records', () => {
    const src = [rec('a'), rec('b')];
    const json = JSON.stringify(serializeProject(src));
    expect(parseProjectFile(json).records).toEqual(src);
  });

  it('GĐ10: round-trip giữ params.style.fillColor/fillOpacity của đa giác', () => {
    const poly: CreationRecord = {
      uid: 'p1',
      elType: 'polygon',
      jxgType: 'polygon',
      parentIds: ['a', 'b', 'c'],
      params: { style: { fillColor: '#16a34a', fillOpacity: 0.25 } },
    };
    const json = JSON.stringify(serializeProject([rec('a'), rec('b'), rec('c'), poly]));
    const loaded = parseProjectFile(json).records;
    expect(loaded[3].params.style).toEqual({
      fillColor: '#16a34a',
      fillOpacity: 0.25,
    });
  });

  it('GĐ12: record stroke (elType mới, tự chứa pts) round-trip nguyên vẹn', () => {
    const stroke: CreationRecord = {
      uid: 's1',
      elType: 'stroke',
      jxgType: 'stroke',
      parentIds: [],
      params: { pts: [0, 0, 1.5, 2.25, 3, 1] },
    };
    const json = JSON.stringify(serializeProject([stroke]));
    const loaded = parseProjectFile(json).records;
    expect(loaded).toHaveLength(1);
    expect(loaded[0]).toEqual(stroke);
  });

  it('GĐ11: round-trip giữ nội dung + fontSize của text chứa ký hiệu toán', () => {
    const text: CreationRecord = {
      uid: 't1',
      elType: 'text',
      jxgType: 'text',
      parentIds: [],
      params: {
        x: -2,
        y: -2,
        content: '△ABC ∽ △DEF, ∠B = 45°',
        style: { fontSize: 34 },
      },
    };
    const json = JSON.stringify(serializeProject([text]));
    const loaded = parseProjectFile(json).records;
    expect(loaded[0].params.content).toBe('△ABC ∽ △DEF, ∠B = 45°');
    expect(loaded[0].params.style).toEqual({ fontSize: 34 });
  });

  it('GĐ13: round-trip giữ text nhiều dòng (\\n trong content)', () => {
    const text: CreationRecord = {
      uid: 't2',
      elType: 'text',
      jxgType: 'text',
      parentIds: [],
      params: { x: 1, y: 3, content: 'Cho tam giác ABC\nvuông tại A\n\ncạnh huyền BC', style: { fontSize: 26 } },
    };
    const json = JSON.stringify(serializeProject([text]));
    expect(json).toContain('Cho tam giác ABC\\nvuông tại A\\n\\ncạnh huyền BC');
    const loaded = parseProjectFile(json).records;
    expect(loaded[0].params.content).toBe(
      'Cho tam giác ABC\nvuông tại A\n\ncạnh huyền BC',
    );
  });
});

describe('fontScale (GĐ9)', () => {
  it('serialize omit fontScale khi = 1 hoặc không truyền', () => {
    const json1 = JSON.stringify(serializeProject([rec('a')]));
    expect(json1).not.toContain('fontScale');
    const json2 = JSON.stringify(serializeProject([rec('a')], { fontScale: 1 }));
    expect(json2).not.toContain('fontScale');
  });

  it('serialize ghi fontScale ≠ 1 và round-trip giữ nguyên', () => {
    const text = JSON.stringify(serializeProject([rec('a')], { fontScale: 1.25 }));
    expect(text).toContain('"fontScale":1.25');
    expect(parseProjectFile(text).fontScale).toBe(1.25);
  });

  it('parse file cũ KHÔNG có fontScale → undefined (= 100%)', () => {
    const old = JSON.stringify({
      app: 'geodraw',
      version: 1,
      savedAt: '2026-08-23T00:00:00Z',
      records: [rec('u1')],
    });
    expect(parseProjectFile(old).fontScale).toBeUndefined();
  });

  it('parse fontScale sai kiểu / ngoài biên [0.5..3] → undefined', () => {
    const mk = (fs: unknown): string =>
      JSON.stringify({
        app: 'geodraw',
        version: 1,
        savedAt: '',
        fontScale: fs,
        records: [rec('u1')],
      });
    expect(parseProjectFile(mk('to')).fontScale).toBeUndefined();
    expect(parseProjectFile(mk(NaN)).fontScale).toBeUndefined(); // stringify → null
    expect(parseProjectFile(mk(0.2)).fontScale).toBeUndefined();
    expect(parseProjectFile(mk(9)).fontScale).toBeUndefined();
  });

  it('biên [0.5, 3] được nhận', () => {
    const mk = (fs: number): string =>
      JSON.stringify({
        app: 'geodraw',
        version: 1,
        savedAt: '',
        fontScale: fs,
        records: [rec('u1')],
      });
    expect(parseProjectFile(mk(0.5)).fontScale).toBe(0.5);
    expect(parseProjectFile(mk(3)).fontScale).toBe(3);
  });
});

describe('projectFileName', () => {
  it('đúng mẫu hinh-hoc-YYYYMMDD-HHmmss.json', () => {
    expect(projectFileName(new Date(2026, 7, 23, 9, 5, 3))).toBe(
      'hinh-hoc-20260823-090503.json',
    );
  });
});

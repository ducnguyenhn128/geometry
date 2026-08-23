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
});

describe('projectFileName', () => {
  it('đúng mẫu hinh-hoc-YYYYMMDD-HHmmss.json', () => {
    expect(projectFileName(new Date(2026, 7, 23, 9, 5, 3))).toBe(
      'hinh-hoc-20260823-090503.json',
    );
  });
});

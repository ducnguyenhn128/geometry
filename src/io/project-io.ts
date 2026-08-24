import { GEO_ELEMENT_TYPES } from '../engine/types';
import type { CreationRecord, GeoElementType, ProjectFile } from '../engine/types';

export const PROJECT_APP = 'geodraw';
export const PROJECT_VERSION = 1;

/** GĐ9: biên hợp lệ của fontScale trong file dự án. */
export const FONT_SCALE_MIN = 0.5;
export const FONT_SCALE_MAX = 3;

const KNOWN_EL_TYPES = new Set<string>(GEO_ELEMENT_TYPES);

export class ProjectLoadError extends Error {}

const requireNonEmptyString = (v: unknown, msg: string): string => {
  if (typeof v !== 'string' || v.length === 0) throw new ProjectLoadError(msg);
  return v;
};

/** GĐ9: đọc fontScale từ JSON thô — sai kiểu/ngoại biên → undefined (= 100%). */
const parseFontScale = (v: unknown): number | undefined => {
  if (typeof v !== 'number' || !Number.isFinite(v)) return undefined;
  if (v < FONT_SCALE_MIN || v > FONT_SCALE_MAX) return undefined;
  return v;
};

/** Deep-clone records hiện tại thành file dự án v1 (cha đứng trước con). */
export const serializeProject = (
  records: readonly CreationRecord[],
  options: { fontScale?: number } = {},
): ProjectFile => {
  // Thứ tự key cố định app→version→savedAt→fontScale?→records để round-trip
  // byte-stable; omit fontScale khi = 1 (file cũ không đổi).
  const scale =
    typeof options.fontScale === 'number' && Number.isFinite(options.fontScale)
      ? parseFontScale(options.fontScale)
      : undefined;
  return {
    app: PROJECT_APP,
    version: PROJECT_VERSION,
    savedAt: new Date().toISOString(),
    ...(scale !== undefined && scale !== 1 ? { fontScale: scale } : {}),
    records: JSON.parse(JSON.stringify(records)) as CreationRecord[],
  };
};

/**
 * Parse + validate tệp dự án, tái dựng record sạch (loại key lạ).
 * Nghiêm ngặt ở mức cấu trúc: uid/jxgType/elType/parentIds/params;
 * quan hệ phụ thuộc cha-con được kiểm khi instantiate.
 */
export const parseProjectFile = (text: string): ProjectFile => {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new ProjectLoadError('tệp không phải JSON hợp lệ');
  }
  if (typeof data !== 'object' || data === null) {
    throw new ProjectLoadError('nội dung không có cấu trúc');
  }
  const obj = data as Record<string, unknown>;
  if (obj.app !== PROJECT_APP || obj.version !== PROJECT_VERSION) {
    throw new ProjectLoadError(
      `chỉ hỗ trợ dự án ${PROJECT_APP} version ${PROJECT_VERSION}`,
    );
  }
  if (!Array.isArray(obj.records)) {
    throw new ProjectLoadError('thiếu danh sách đối tượng (records)');
  }

  const seen = new Set<string>();
  const records = obj.records.map((raw, i): CreationRecord => {
    if (typeof raw !== 'object' || raw === null) {
      throw new ProjectLoadError(`đối tượng #${i}: không phải record`);
    }
    const r = raw as Record<string, unknown>;
    const uid = requireNonEmptyString(r.uid, `đối tượng #${i}: thiếu uid`);
    const jxgType = requireNonEmptyString(r.jxgType, `đối tượng #${i}: thiếu jxgType`);
    const elType = requireNonEmptyString(r.elType, `đối tượng #${i}: thiếu elType`);
    if (!KNOWN_EL_TYPES.has(elType)) {
      throw new ProjectLoadError(`đối tượng #${i}: elType không hỗ trợ (${elType})`);
    }
    if (!Array.isArray(r.parentIds)) {
      throw new ProjectLoadError(`đối tượng #${i}: parentIds phải là mảng`);
    }
    if (typeof r.params !== 'object' || r.params === null) {
      throw new ProjectLoadError(`đối tượng #${i}: params phải là object`);
    }
    if (seen.has(uid)) throw new ProjectLoadError(`đối tượng #${i}: trùng uid ${uid}`);
    seen.add(uid);
    // Trật tự key khớp CreationRecord để save→load cho JSON byte-stable
    return {
      uid,
      elType: elType as GeoElementType,
      jxgType,
      parentIds: r.parentIds as string[],
      params: r.params as Record<string, unknown>,
      ...(typeof r.name === 'string' && r.name.length > 0 ? { name: r.name } : {}),
    };
  });

  return {
    app: PROJECT_APP,
    version: PROJECT_VERSION,
    savedAt: String(obj.savedAt ?? ''),
    fontScale: parseFontScale(obj.fontScale),
    records,
  };
};

/** YYYYMMDD-HHmmss */
export const fileStamp = (d = new Date()): string => {
  const p = (n: number): string => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
};

/** hinh-hoc-YYYYMMDD-HHmmss.json */
export const projectFileName = (d = new Date()): string =>
  `hinh-hoc-${fileStamp(d)}.json`;

export const downloadBlob = (blob: Blob, filename: string): void => {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
};

export const downloadTextFile = (
  filename: string,
  content: string,
  mime = 'application/json',
): void => {
  downloadBlob(new Blob([content], { type: mime }), filename);
};

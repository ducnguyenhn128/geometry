import { buildCtx, defaultOptions, wrapOutput } from './context';
import type { CreationRecord } from '../engine/types';
import type { ExportOptions, PointResolver } from './types';
import { TikZExportError } from './types';
import { emitMacroRecord, finishMacro } from './macro';

/**
 * Sinh mã TikZ từ records + resolver tọa độ — HÀM THUẦN, không đụng engine:
 * - macro mode: intent tkz-euclide theo tên điểm cha (bảng mappings planGD4.md §2.2)
 * - coordinate mode: pure TikZ từ tọa độ số (B2)
 */
export function exportTikZ(
  records: CreationRecord[],
  resolver: PointResolver,
  options: Partial<ExportOptions> = {},
): string {
  if (records.length === 0) {
    throw new TikZExportError('Chưa có đối tượng nào để xuất');
  }
  const opts: ExportOptions = { ...defaultOptions(), ...options };
  if (opts.mode === 'coordinate') {
    // B2 sẽ bổ sung nhánh pure-TikZ
    throw new TikZExportError('Chế độ tọa độ sẽ được bổ sung ở bước B2');
  }
  const ctx = buildCtx(records, resolver, opts);
  for (const rec of records) {
    emitMacroRecord(ctx, rec);
  }
  finishMacro(ctx);
  return wrapOutput(opts, ctx);
}

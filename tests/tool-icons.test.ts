import { describe, expect, it } from 'vitest';
import { GEO_ELEMENT_TYPES } from '../src/engine/types';
import { TOOL_DESCRIPTORS } from '../src/tools/registry';
import {
  ELTYPE_ICONS,
  TOOL_ICONS,
  elTypeIconSvg,
  toolIconSvg,
} from '../src/ui/icons/tool-icons';

describe('tool-icons (GĐ6)', () => {
  it('mỗi tool trong registry đều có icon SVG riêng', () => {
    for (const desc of TOOL_DESCRIPTORS) {
      const svg = TOOL_ICONS[desc.id];
      expect(svg, `thiếu icon cho tool "${desc.id}"`).toBeTruthy();
      expect(svg).toContain('<svg');
      expect(svg).toContain('viewBox="0 0 24 24"');
    }
    expect(Object.keys(TOOL_ICONS)).toHaveLength(TOOL_DESCRIPTORS.length);
  });

  it('không có 2 tool dùng chung một icon (nguyên nhân cũ: glyph FA trùng)', () => {
    const seen = new Map<string, string>();
    for (const [id, svg] of Object.entries(TOOL_ICONS)) {
      expect(seen.has(svg), `icon của "${id}" trùng với "${seen.get(svg)}"`).toBe(false);
      seen.set(svg, id);
    }
  });

  it('elType nào cũng có icon (Record đủ key + fallback an toàn)', () => {
    for (const elType of GEO_ELEMENT_TYPES) {
      expect(ELTYPE_ICONS[elType]).toContain('<svg');
      expect(elTypeIconSvg(elType)).toContain('<svg');
    }
    // elType lạ ngoài danh sách → fallback vẫn là SVG hợp lệ
    expect(elTypeIconSvg('alien' as never)).toContain('<svg');
    expect(toolIconSvg('khong-ton-tai')).toContain('<svg');
  });
});

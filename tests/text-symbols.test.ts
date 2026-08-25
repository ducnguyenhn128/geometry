import { describe, expect, it } from 'vitest';
import {
  DEFAULT_TEXT_SIZE_ID,
  SYMBOL_PALETTE,
  TEXT_SNIPPETS,
  TEXT_SIZE_PRESETS,
  matchSnippets,
  nearestPreset,
  presetById,
} from '../src/tools/text-symbols';

describe('TEXT_SIZE_PRESETS — GĐ11', () => {
  it('đủ 5 mức: 18/22/26/30/60 (XL nâng 34→60 theo yêu cầu)', () => {
    expect(TEXT_SIZE_PRESETS.map((p) => p.px)).toEqual([18, 22, 26, 30, 60]);
    expect(DEFAULT_TEXT_SIZE_ID).toBe('normal');
    expect(presetById('normal').px).toBe(26);
  });

  it('presetById rơi về normal khi id lạ', () => {
    expect(presetById('khong-ton-tai' as never).id).toBe('normal');
  });
});

describe('nearestPreset', () => {
  it('map px gốc về preset gần nhất', () => {
    expect(nearestPreset(26).id).toBe('normal');
    expect(nearestPreset(19).id).toBe('tiny');
    expect(nearestPreset(34).id).toBe('large'); // gần 30 hơn 60
    expect(nearestPreset(45).id).toBe('large'); // đúng giữa 30/60 → giữ thứ tự khai báo
    expect(nearestPreset(10).id).toBe('tiny'); // dưới dải → tiny
    expect(nearestPreset(60).id).toBe('xl'); // khớp chuẩn
    expect(nearestPreset(80).id).toBe('xl'); // trên dải → xl
  });

  it('drift ±1 sau nhân/chia fontScale vẫn về đúng preset', () => {
    // 30 × 1.25 = 37.5 → round 38 (effective); 38 / 1.25 = 30.4 → round 30
    expect(nearestPreset(Math.round((38 * 100) / 125)).id).toBe('large');
  });
});

describe('SYMBOL_PALETTE — đủ bộ THCS', () => {
  it('chứa 3 ký hiệu bắt buộc và không trùng nhau', () => {
    const chars = SYMBOL_PALETTE.map((s) => s.char);
    for (const required of ['△', '∽', '°']) expect(chars).toContain(required);
    expect(new Set(chars).size).toBe(chars.length);
  });
});

describe('matchSnippets — gợi ý gõ tắt', () => {
  it('prefix-match theo trigger, giữ thứ tự khai báo', () => {
    expect(matchSnippets('tg').map((s) => s.symbol)).toEqual(['△']);
    expect(matchSnippets('dd').map((s) => s.symbol)).toEqual(['∽']);
    expect(matchSnippets('tam').map((s) => s.symbol)).toEqual(['△']); // prefix dài hơn
    expect(matchSnippets('vg').map((s) => s.symbol)).toEqual(['⊥']);
    expect(matchSnippets('ss').map((s) => s.symbol)).toEqual(['∥']);
    expect(matchSnippets('SONGSONG'.toLowerCase()).map((s) => s.symbol)).toEqual(['∥']);
  });

  it("trigger trùng khớp chính xác ưu tiên lên đầu ('do' → ° trước ∽)", () => {
    expect(matchSnippets('do').map((s) => s.symbol)).toEqual(['°', '∽']);
    // 'd' quá ngắn; 'dong' chỉ còn ∽
    expect(matchSnippets('dong').map((s) => s.symbol)).toEqual(['∽']);
  });

  it('từ ngắn hơn 2 ký tự → không gợi ý', () => {
    expect(matchSnippets('d')).toEqual([]);
    expect(matchSnippets('')).toEqual([]);
    expect(matchSnippets('   ')).toEqual([]);
  });

  it('token không khớp → rỗng; mỗi snippet chỉ xuất hiện 1 lần', () => {
    expect(matchSnippets('xyz')).toEqual([]);
    for (const token of TEXT_SNIPPETS.flatMap((s) => s.triggers)) {
      const hits = matchSnippets(token);
      expect(new Set(hits).size).toBe(hits.length);
      expect(hits.length).toBeGreaterThan(0);
    }
  });
});

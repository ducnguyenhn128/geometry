/**
 * GĐ11: dữ liệu cho tool Văn bản — 5 preset cỡ chữ, palette ký hiệu toán THCS,
 * bảng snippet gõ tắt (popup gợi ý, Tab để chèn). Module thuần, không đụng DOM.
 */

export type TextSizeId = 'tiny' | 'small' | 'normal' | 'large' | 'xl';

export interface TextSizePreset {
  readonly id: TextSizeId;
  readonly label: string;
  /** Nhãn ngắn trên chip. */
  readonly shortLabel: string;
  /** px gốc — nhân tiếp hệ số cỡ chữ tổng thể khi tạo (như nhãn điểm). */
  readonly px: number;
}

/** Chốt với user GĐ11: dải 18–60px (XL nâng 34→60 theo yêu cầu). */
export const TEXT_SIZE_PRESETS: readonly TextSizePreset[] = [
  { id: 'tiny', label: 'Rất nhỏ', shortLabel: 'T', px: 18 },
  { id: 'small', label: 'Nhỏ', shortLabel: 'S', px: 22 },
  { id: 'normal', label: 'Vừa', shortLabel: 'N', px: 26 },
  { id: 'large', label: 'To', shortLabel: 'L', px: 30 },
  { id: 'xl', label: 'Rất to', shortLabel: 'XL', px: 60 },
];

export const DEFAULT_TEXT_SIZE_ID: TextSizeId = 'normal';

export const presetById = (id: TextSizeId): TextSizePreset =>
  TEXT_SIZE_PRESETS.find((p) => p.id === id) ?? TEXT_SIZE_PRESETS[2];

/** Reverse-map px hiệu lực → preset gần nhất (chip active ở property panel/editor). */
export const nearestPreset = (px: number): TextSizePreset => {
  let best = TEXT_SIZE_PRESETS[0];
  let bestDist = Infinity;
  for (const p of TEXT_SIZE_PRESETS) {
    const d = Math.abs(p.px - px);
    if (d < bestDist) {
      bestDist = d;
      best = p;
    }
  }
  return best;
};

export interface MathSymbol {
  readonly char: string;
  readonly name: string;
}

/** Palette chèn thủ công trên editor — đủ bộ hình học phẳng THCS. */
export const SYMBOL_PALETTE: readonly MathSymbol[] = [
  { char: '°', name: 'độ' },
  { char: '∠', name: 'góc' },
  { char: '△', name: 'tam giác' },
  { char: '∽', name: 'đồng dạng' },
  { char: '⊥', name: 'vuông góc' },
  { char: '∥', name: 'song song' },
  { char: '⌒', name: 'cung' },
  { char: '≅', name: 'bằng nhau' },
  { char: '⊙', name: 'đường tròn' },
];

export interface TextSnippet {
  readonly symbol: string;
  readonly name: string;
  /** Mẫu cách dùng — chỉ hiển thị gợi ý, KHÔNG tự chèn. */
  readonly sample: string;
  /** Từ khóa gõ tắt (không dấu, không khoảng trắng) — prefix-match. */
  readonly triggers: readonly string[];
}

/** Snippet gõ tắt theo từ vựng SGK hình học phẳng THCS (lớp 8–9). */
export const TEXT_SNIPPETS: readonly TextSnippet[] = [
  { symbol: '△', name: 'tam giác', sample: '△ABC ∽ △DEF', triggers: ['tg', 'tamgiac'] },
  { symbol: '∽', name: 'đồng dạng', sample: '△ABC ∽ △A′B′C′', triggers: ['dd', 'dongdang'] },
  { symbol: '∠', name: 'góc', sample: '∠ABC = 45°', triggers: ['goc'] },
  { symbol: '⊥', name: 'vuông góc', sample: 'AB ⊥ CD', triggers: ['vg', 'vuonggoc'] },
  { symbol: '∥', name: 'song song', sample: 'AB ∥ CD', triggers: ['ss', 'songsong'] },
  { symbol: '°', name: 'độ', sample: '60°', triggers: ['do'] },
  { symbol: '⌒', name: 'cung', sample: '⌒AB', triggers: ['cung'] },
  { symbol: '≅', name: 'bằng nhau', sample: '△ABC ≅ △DEF', triggers: ['bang', 'bangnhau'] },
  { symbol: '⊙', name: 'đường tròn tâm O', sample: '⊙O', triggers: ['dt', 'duongtron'] },
];

/** Token ≥2 ký tự mới mở popup — tránh nhiễu khi gõ chữ thường. */
export const SNIPPET_MIN_TOKEN = 2;

/**
 * Gợi ý cho token đang gõ: khớp tiền tố (không phân biệt hoa/thường) với mọi
 * trigger; trigger TRÙNG KHỚP CHÍNH XÁC được ưu tiên lên đầu ('do' → ° trước
 * 'dongdang' → ∽), trong từng nhóm giữ thứ tự khai báo, mỗi snippet 1 lần.
 */
export const matchSnippets = (token: string): TextSnippet[] => {
  const t = token.trim().toLowerCase();
  if (t.length < SNIPPET_MIN_TOKEN) return [];
  const seen = new Set<TextSnippet>();
  const exact: TextSnippet[] = [];
  const prefix: TextSnippet[] = [];
  for (const s of TEXT_SNIPPETS) {
    if (seen.has(s)) continue;
    if (s.triggers.some((tr) => tr.toLowerCase() === t)) {
      seen.add(s);
      exact.push(s);
    } else if (s.triggers.some((tr) => tr.toLowerCase().startsWith(t))) {
      seen.add(s);
      prefix.push(s);
    }
  }
  return [...exact, ...prefix];
};

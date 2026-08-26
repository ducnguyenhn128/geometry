import { describe, expect, it } from 'vitest';
import { LINE_HEIGHT_EM, normalizeMultiline, splitMultiline } from '../src/engine/text-multiline';

describe('normalizeMultiline (GĐ13)', () => {
  it('CRLF/CR về LF', () => {
    expect(normalizeMultiline('a\r\nb\rc')).toBe('a\nb\nc');
  });

  it('trim hai đầu khối nhưng GIỮ dòng trống ở giữa', () => {
    expect(normalizeMultiline('\n  a \n\n b  \n')).toBe('a \n\n b');
  });

  it('chuỗi toàn khoảng trắng → rỗng (commit = hủy/xóa)', () => {
    expect(normalizeMultiline(' \r\n \n ')).toBe('');
  });

  it('không đụng nội dung 1 dòng thường', () => {
    expect(normalizeMultiline('△ABC ∽ △DEF')).toBe('△ABC ∽ △DEF');
  });
});

describe('splitMultiline', () => {
  it('tách theo \\n, giữ dòng trống làm phần tử rỗng', () => {
    expect(splitMultiline('a\nb')).toEqual(['a', 'b']);
    expect(splitMultiline('a\n\nb')).toEqual(['a', '', 'b']);
    expect(splitMultiline('chỉ một dòng')).toEqual(['chỉ một dòng']);
  });

  it('hằng số line-height dùng cho dy tspan', () => {
    expect(LINE_HEIGHT_EM).toBe(1.25);
  });
});

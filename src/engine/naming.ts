const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

/**
 * Cấp phát tên nhãn (A, B, ..., Z, A1, B1, ...), cho phép user chiếm tên
 * và trả lại khi xóa để tránh trùng lặp.
 */
export class NameRegistry {
  private used = new Set<string>();

  constructor(initial: Iterable<string> = []) {
    for (const name of initial) this.used.add(name);
  }

  isUsed(name: string): boolean {
    return this.used.has(name);
  }

  take(preferred?: string): string {
    if (preferred && !this.used.has(preferred)) {
      this.used.add(preferred);
      return preferred;
    }
    const next = this.next();
    this.used.add(next);
    return next;
  }

  release(name: string): void {
    this.used.delete(name);
  }

  /** Đặt tên cụ thể; trả false nếu tên đã bị chiếm. */
  takeSpecific(name: string): boolean {
    if (this.used.has(name)) return false;
    this.used.add(name);
    return true;
  }

  /** Đổi tên: release cũ, chiếm tên mới. Trả false nếu tên mới bị trùng. */
  rename(oldName: string, newName: string): boolean {
    if (!this.used.has(oldName)) return false;
    if (this.used.has(newName)) return false;
    this.used.delete(oldName);
    this.used.add(newName);
    return true;
  }

  /** Xóa toàn bộ tên đã cấp — dùng khi rebuild/load từ đầu. */
  reset(): void {
    this.used.clear();
  }

  private next(): string {
    for (const ch of LETTERS) if (!this.used.has(ch)) return ch;
    for (let i = 1; ; i++) {
      for (const ch of LETTERS) {
        const candidate = `${ch}${i}`;
        if (!this.used.has(candidate)) return candidate;
      }
    }
  }
}

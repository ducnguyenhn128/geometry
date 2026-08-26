import type JXG from 'jsxgraph';
import { normalizeMultiline } from '../engine/text-multiline';
import {
  DEFAULT_TEXT_SIZE_ID,
  SNIPPET_MIN_TOKEN,
  SYMBOL_PALETTE,
  TEXT_SIZE_PRESETS,
  matchSnippets,
  nearestPreset,
  presetById,
} from '../tools/text-symbols';
import type { TextSnippet, TextSizePreset } from '../tools/text-symbols';

/** Dữ liệu trả về khi người dùng xác nhận editor. */
export interface TextCommitPayload {
  /** Đã chuẩn hóa: LF, trim hai đầu khối, có thể chứa `\n`. */
  content: string;
  /** px GỐC theo preset — factory tự nhân hệ số tổng thể. */
  fontSizePx: number;
}

export interface TextEditorActions {
  /** Tạo mới: commit khác rỗng. Sửa: commit khi nội dung/size đổi. */
  onCommit(payload: TextCommitPayload): void;
  /** Chỉ ở chế độ sửa: xác nhận với nội dung rỗng = xóa phần tử. */
  onDelete?(): void;
}

/**
 * GĐ11: editor chữ nổi tại chỗ trên canvas kiểu GeoGebra — ô nhập + 5 chip cỡ
 * chữ + palette ký hiệu + popup gợi ý gõ tắt (Tab để chèn).
 * GĐ13 đa dòng: textarea — Enter xuống dòng, Ctrl/Cmd+Enter chốt,
 * Esc hủy, bấm ngoài chốt (nếu đang mở và bấm vào vùng canvas thì chặn luôn
 * event để không mở editor mới ngay tại đó).
 */
export class TextEditorUI {
  private readonly root: HTMLDivElement;
  private readonly input: HTMLTextAreaElement;
  private readonly suggestBox: HTMLDivElement;
  private readonly sizesRow: HTMLDivElement;
  private readonly hint: HTMLDivElement;

  private activeSize: TextSizePreset = presetById(DEFAULT_TEXT_SIZE_ID);
  private actions: TextEditorActions | null = null;
  private editing: JXG.Text | null = null;
  private worldPos: { x: number; y: number } | null = null;
  private suggestItems: TextSnippet[] = [];
  private suggestIndex = 0;

  constructor(
    private readonly container: HTMLElement,
    private readonly worldToPx: (p: { x: number; y: number }) => { x: number; y: number },
    private readonly getFontScale: () => number,
  ) {
    this.root = document.createElement('div');
    this.root.className = 'text-editor';
    this.root.hidden = true;

    const row = document.createElement('div');
    row.className = 'text-editor-input-row';
    this.input = document.createElement('textarea');
    this.input.className = 'text-editor-input';
    this.input.rows = 2;
    this.input.placeholder =
      'Nhập chữ… (tg→△, dd→∽, vg→⊥, ss→∥) · Enter xuống dòng';
    this.input.spellcheck = false;
    row.appendChild(this.input);

    this.suggestBox = document.createElement('div');
    this.suggestBox.className = 'text-editor-suggest';
    this.suggestBox.hidden = true;

    const tools = document.createElement('div');
    tools.className = 'text-editor-tools';
    this.sizesRow = document.createElement('div');
    this.sizesRow.className = 'text-editor-sizes btn-row';
    tools.appendChild(this.sizesRow);

    const symRow = document.createElement('div');
    symRow.className = 'text-editor-symbols btn-row';
    for (const sym of SYMBOL_PALETTE) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn btn-sm btn-secondary text-symbol-btn';
      b.textContent = sym.char;
      b.title = `Chèn ${sym.name}`;
      // preventDefault giữ focus trong input — con trỏ không nhảy mất chỗ.
      b.addEventListener('pointerdown', (e) => e.preventDefault());
      b.addEventListener('click', () => this.insertAtCursor(sym.char));
      symRow.appendChild(b);
    }
    tools.appendChild(symRow);

    this.hint = document.createElement('div');
    this.hint.className = 'text-editor-hint';
    this.hint.textContent =
      'Ctrl+Enter chốt · Tab nhận gợi ý · Enter xuống dòng · Esc hủy';

    this.root.append(row, this.suggestBox, tools, this.hint);
    container.appendChild(this.root);

    this.buildSizeChips();
    this.bindEvents();
  }

  isOpen(): boolean {
    return !this.root.hidden;
  }

  /** Mở để tạo chữ mới tại vị trí thế giới. */
  openNew(worldPos: { x: number; y: number }, actions: TextEditorActions): void {
    this.editing = null;
    this.worldPos = worldPos;
    this.actions = actions;
    this.input.value = '';
    this.show();
  }

  /**
   * Mở để sửa phần tử text có sẵn. `fontSizeBase` là px gốc (đã chia fontScale)
   * dùng chọn chip gần nhất; commit chỉ bắn khi nội dung hoặc cỡ chữ đổi.
   * `worldPos` neo hộp editor cạnh chữ đang sửa.
   */
  openEdit(
    el: JXG.Text,
    initial: { content: string; fontSizeBase: number },
    worldPos: { x: number; y: number },
    actions: TextEditorActions,
  ): void {
    this.editing = el;
    this.worldPos = worldPos;
    this.actions = actions;
    this.input.value = initial.content;
    this.activeSize = nearestPreset(initial.fontSizeBase);
    this.refreshSizeChips();
    this.show();
  }

  /** Đóng KHÔNG commit (Esc / đổi tool / bắt đầu thao tác khác). */
  close(): void {
    if (!this.isOpen()) return;
    this.root.hidden = true;
    this.actions = null;
    this.editing = null;
    this.worldPos = null;
    this.hideSuggestions();
  }

  private show(): void {
    this.refreshSizeChips();
    this.hideSuggestions();
    this.root.hidden = false;
    this.autoGrow();
    this.place();
    // rAF: focus() gọi trong pointerdown sẽ bị default-action của mousedown
    // (đặt focus về body) ghi đè — đợi xử lý mặc định xong rồi mới focus.
    requestAnimationFrame(() => {
      this.input.focus();
      this.input.select();
    });
  }

  /** GĐ13: textarea cao theo nội dung (đến trần max-height trong CSS). */
  private autoGrow(): void {
    const el = this.input;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }

  /** Đặt vị trí theo tọa độ canvas px, kẹp trong khung sau khi đo kích thước. */
  private place(): void {
    const anchor = this.worldPos ? this.worldToPx(this.worldPos) : { x: 0, y: 0 };
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    const bw = this.root.offsetWidth || 320;
    const bh = this.root.offsetHeight || 140;
    let left = anchor.x - 8;
    let top = anchor.y - bh - 12;
    left = Math.min(Math.max(8, left), Math.max(8, w - bw - 8));
    top = Math.min(Math.max(8, top), Math.max(8, h - bh - 8));
    this.root.style.left = `${left}px`;
    this.root.style.top = `${top}px`;
  }

  private buildSizeChips(): void {
    for (const preset of TEXT_SIZE_PRESETS) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn btn-sm btn-secondary text-size-chip';
      b.dataset.sizeId = preset.id;
      b.textContent = preset.shortLabel;
      b.title = `${preset.label} (${preset.px}px)`;
      b.addEventListener('click', () => {
        this.activeSize = preset;
        this.refreshSizeChips();
        this.input.focus();
      });
      this.sizesRow.appendChild(b);
    }
    this.refreshSizeChips();
  }

  private refreshSizeChips(): void {
    for (const chip of this.sizesRow.querySelectorAll<HTMLButtonElement>('.text-size-chip')) {
      chip.classList.toggle('active', chip.dataset.sizeId === this.activeSize.id);
    }
    // Preview cỡ chữ đúng như sẽ hiển thị trên canvas (gồm hệ số tổng thể).
    this.input.style.fontSize = `${Math.round(this.activeSize.px * this.getFontScale())}px`;
  }

  private bindEvents(): void {
    this.input.addEventListener('input', () => {
      this.autoGrow();
      this.place();
      this.updateSuggestions();
    });
    this.input.addEventListener('keydown', (e) => this.onInputKeyDown(e));

    // Bấm ra ngoài = commit. Bấm vào canvas thì chặn luôn event để không
    // mở editor mới ngay tại chỗ vừa commit.
    document.addEventListener(
      'pointerdown',
      (e) => {
        if (!this.isOpen()) return;
        const target = e.target as Node | null;
        if (target && this.root.contains(target)) return;
        this.commitFromOutside();
        if (target && this.container.querySelector('#jxgbox')?.contains(target)) {
          e.stopPropagation();
        }
      },
      true,
    );

    // Kéo/zoom làm anchor lệch — đóng không commit là an toàn nhất.
    this.container.addEventListener('wheel', () => this.close(), { passive: true });
  }

  private onInputKeyDown(e: KeyboardEvent): void {
    // GĐ13: Enter (không phím phụ) = xuống dòng mặc định của textarea;
    // Ctrl/Cmd/Alt+Enter mới chốt.
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey || e.altKey)) {
      e.preventDefault();
      this.commit();
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      this.close();
      return;
    }
    if (e.key === 'Tab' && this.suggestItems.length > 0) {
      e.preventDefault();
      this.acceptSuggestion(this.suggestItems[this.suggestIndex]);
      return;
    }
    if (e.key === 'ArrowDown' && this.suggestItems.length > 0) {
      e.preventDefault();
      this.moveHighlight(1);
      return;
    }
    if (e.key === 'ArrowUp' && this.suggestItems.length > 0) {
      e.preventDefault();
      this.moveHighlight(-1);
    }
  }

  // --- Gợi ý gõ tắt ---

  private currentToken(): { text: string; start: number; end: number } {
    const v = this.input.value;
    const end = this.input.selectionStart ?? v.length;
    let start = end;
    while (start > 0 && !/\s/.test(v[start - 1] ?? '')) start -= 1;
    return { text: v.slice(start, end), start, end };
  }

  private updateSuggestions(): void {
    const token = this.currentToken();
    this.suggestItems =
      token.text.trim().length >= SNIPPET_MIN_TOKEN ? matchSnippets(token.text) : [];
    this.suggestIndex = 0;
    if (this.suggestItems.length === 0) {
      this.hideSuggestions();
      return;
    }
    this.suggestBox.innerHTML = '';
    this.suggestItems.forEach((snippet, i) => {
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'text-editor-suggest-item';
      const sym = document.createElement('span');
      sym.className = 'suggest-symbol';
      sym.textContent = snippet.symbol;
      const name = document.createElement('span');
      name.className = 'suggest-name';
      name.textContent = snippet.name;
      const sample = document.createElement('span');
      sample.className = 'suggest-sample';
      sample.textContent = snippet.sample;
      item.append(sym, name, sample);
      item.addEventListener('pointerdown', (e) => e.preventDefault());
      item.addEventListener('click', () => this.acceptSuggestion(snippet));
      if (i === this.suggestIndex) item.classList.add('active');
      this.suggestBox.appendChild(item);
    });
    this.suggestBox.hidden = false;
    this.hint.textContent = 'Tab/click nhận gợi ý · Enter chèn chữ · Esc hủy';
  }

  private moveHighlight(delta: -1 | 1): void {
    const n = this.suggestItems.length;
    this.suggestIndex = (this.suggestIndex + delta + n) % n;
    for (const [i, item] of [...this.suggestBox.children].entries()) {
      item.classList.toggle('active', i === this.suggestIndex);
    }
  }

  /** Thay token đang gõ bằng ký hiệu của snippet, giữ focus + con trỏ. */
  private acceptSuggestion(snippet: TextSnippet): void {
    const { start, end } = this.currentToken();
    const v = this.input.value;
    this.input.value = v.slice(0, start) + snippet.symbol + v.slice(end);
    const caret = start + snippet.symbol.length;
    this.input.setSelectionRange(caret, caret);
    this.hideSuggestions();
    this.autoGrow();
    this.input.focus();
  }

  private hideSuggestions(): void {
    this.suggestBox.hidden = true;
    this.suggestBox.innerHTML = '';
    this.suggestItems = [];
    this.suggestIndex = 0;
    this.hint.textContent =
      'Ctrl+Enter chốt · Tab nhận gợi ý · Enter xuống dòng · Esc hủy';
  }

  /** Palette ký hiệu: chèn ký tự tại vị trí con trỏ trong ô nhập. */
  private insertAtCursor(char: string): void {
    const start = this.input.selectionStart ?? this.input.value.length;
    const end = this.input.selectionEnd ?? start;
    const v = this.input.value;
    this.input.value = v.slice(0, start) + char + v.slice(end);
    const caret = start + char.length;
    this.input.setSelectionRange(caret, caret);
    this.autoGrow();
    this.input.focus();
  }

  // --- Commit ---

  private payload(): TextCommitPayload | null {
    const content = normalizeMultiline(this.input.value);
    if (!content) return null;
    return { content, fontSizePx: this.activeSize.px };
  }

  private commit(): void {
    if (!this.actions) {
      this.close();
      return;
    }
    const actions = this.actions;
    const payload = this.payload();
    if (this.editing && !payload) {
      // Đang sửa mà rỗng → xóa phần tử (thói quen GeoGebra).
      this.close();
      actions.onDelete?.();
      return;
    }
    if (!payload) {
      this.close();
      return;
    }
    this.close();
    actions.onCommit(payload);
  }

  private commitFromOutside(): void {
    this.commit();
  }
}

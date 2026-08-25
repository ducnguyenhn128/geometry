# PLAN GĐ11 — Viết chữ trên màn hình (text tool nâng cấp)

> **Trạng thái:** ✅ Hoàn tất (2026-08-25)
>
> **Phạm vi (5 quyết định đã chốt với user):**
> **(1) Editor overlay tại chỗ** trên canvas kiểu GeoGebra (không dialog);
> **(2) Gõ tắt = popup gợi ý + Tab/click chèn** — KHÔNG tự thay âm thầm;
> **(3) 5 mức cỡ chữ px gốc: tiny=18 · small=22 · normal=26 · large=30 · xl=34**;
> **(4) Có sửa chữ đã viết** bằng double-click (tool Chọn) + op history mới `content`;
> **(5) Bộ ký hiệu đủ THCS**: ° ∠ △ ∽ ⊥ ∥ ⌒ ≅ ⊙.

---

## 0. Quyết định thiết kế đã chốt

| Vấn đề | Quyết định |
|---|---|
| Editor | Overlay absolute trong `.canvas-area`, đặt tại điểm click; Enter=commit, Esc=hủy, click ngoài=commit nếu khác rỗng |
| Cỡ chữ | Chip T/S/N/L/XL chọn preset px gốc; tạo mới nhân tiếp hệ số tổng thể `fontScale` như nhãn điểm |
| Lưu cỡ chữ | Bake ngay lúc tạo vào `params.style.fontSize` → 1 create-op duy nhất, replay/save-load dùng cơ chế sẵn có |
| Gõ tắt | Popup gợi ý khi token đang gõ khớp tiền tố; ↑↓ điều hướng, Tab/Enter-trong-popup/click để chèn ký hiệu |
| Sửa chữ | Double-click text ở tool Chọn + nút "Sửa nội dung…" ở property panel; commit rỗng khi sửa = xóa text |
| Undo sửa chữ | Op mới `{type:'content', uid, from, to}` — replay mutate `record.params.content` + `setText` |
| TikZ | Map ký hiệu Unicode → macro LaTeX SAU khi escape, cả macro lẫn coordinate mode |
| Trần cỡ chữ | Nâng `FONT_SIZE_MAX` 36→72 (34×200%=68 vừa; 300% clamp 72 — chấp nhận) |

## 1. Hiện trạng — ràng buộc từ code

| Thực tế | Hệ quả |
|---|---|
| `TextTool` dùng `window.prompt` (composite-tools.ts:116) | Không có chỗ cho size/symbol/suggestion → viết lại hoàn toàn |
| `createText` hardcode `fontSize: scaledFont(BASE_TEXT_FONT)` (factory.ts:461) | Cần nhận fontSize tùy chọn qua opts |
| `FONT_SIZE_MAX=36` (factory.ts:44) | Preset 26–34 × scale sẽ bị kẹp → phải nâng trần |
| `escapeLatexText` chỉ escape ASCII đặc biệt (names.ts:2) | Unicode toán (△∽°…) vào thẳng `\node{}` → pdflatex T5 hỏng |
| HistoryOp chưa có loại sửa nội dung (types.ts:52) | Thêm `'content'`; applyOp xử lý riêng |
| Shortcut bỏ qua INPUT/TEXTAREA đang focus (shortcuts.ts:22) | Editor inline không đụng phím tắt — miễn input giữ focus |
| dblclick canvas gọi `activeTool.onDoubleClick()` không kèm vị trí (main.ts:225) | Sửa main.ts: pick theo event rồi mở editor nếu trúng text |

## 2. Các thay đổi

### 2.1 Module dữ liệu `src/tools/text-symbols.ts`
- `TEXT_SIZE_PRESETS`: `{id:'tiny'|'small'|'normal'|'large'|'xl', label:VI, px:18..34}`.
- `SYMBOL_PALETTE`: mảng `{char, name}` — ° ∠ △ ∽ ⊥ ∥ ⌒ ≅ ⊙.
- `SNIPPETS`: trigger viết tắt/tên đầy đủ → symbol + mẫu dùng
  (`tg`/`tamgiac`→△, `dd`/`dongdang`→∽, `do`→°, `goc`→∠, `vg`/`vuonggoc`→⊥,
  `ss`/`song-song`/`song song`→∥, `cung`→⌒, `bang`→≅, `dt`/`duongtron`→⊙).
- `matchSnippets(token)`: prefix-match không dấu, trả danh sách gợi ý.
- `nearestPreset(px)`: reverse-map px → preset (property panel hiển thị chip active).

### 2.2 TikZ exporter
- `src/tikz/names.ts`: thêm `latexMathSymbols(s)` map sau escape:
  °→`$^\circ$` · ∠→`$\angle$` · △→`$\triangle$` · ∽/∼→`$\sim$` · ⊥→`$\perp$` ·
  ∥→`$\parallel$` · ⌒→`$\frown$` · ≅→`$\cong$` · ⊙→`$\odot$`.
- Áp tại `macro.ts` (text node) và `coordinate.ts` (text node).
- Golden fixture mới chứa ký hiệu × 2 mode.

### 2.3 Factory
- `FONT_SIZE_MAX` 36→72.
- `createText(x, y, content, opts?)`: opts thêm `fontSizePx?: number` (px GỐC
  trước fontScale); buildByType case 'text' truyền lại từ `params.style.fontSize`.

### 2.4 Editor `src/ui/text-editor.ts`
- Overlay: input + hàng chip 5 cỡ + hàng nút ký hiệu + popup gợi ý.
- Preview cỡ chữ: input style `font-size: px × globalFontScale`.
- API: `openNew(screenPos, onCommit)`, `openEdit(el, onCommit)`, đóng = hủy.
- Khi commit: callback nhận `{content, fontSizePx}` — tool/factory lo phần còn lại.

### 2.5 Tool + wiring
- `TextTool.onPress`: mở editor tại pos; commit → `createText(..., {fontSizePx})`.
- `main.ts` dblclick: pick theo event; trúng managed text → editor prefill;
  commit → op `content` (hoặc xóa nếu rỗng).
- Property panel: text có nút "Sửa nội dung…" + hàng chip cỡ chữ thay stepper.

## 3. Tests & kiểm chứng

- Unit: matchSnippets, nearestPreset, latexMathSymbols, IO round-trip
  content+fontSize, history op content replay.
- Golden: `18-text-ky-hieu` × 2 mode; golden cũ bất biến.
- E2E `scripts/e2e-text.mjs`: tạo chữ (chọn size XL, gõ "tg" → Tab chèn △),
  assert record; double-click sửa → undo/redo; save/load round-trip; TikZ chứa
  `$\triangle$`. Regression toàn bộ e2e cũ + perf-check --assert.

## 4. Không làm

- ❌ MathJax/KaTeX render công thức · ❌ multiline (nhiều dòng) ·
- ❌ auto-replace âm thầm khi gõ · ❌ đổi cơ chế A−/A+ tổng thể ·
- ❌ kéo nhãn text độc lập (đã có sẵn qua drag thường).

## 5. Thứ tự thực hiện

planGD11.md → text-symbols.ts → TikZ map (+unit/golden) → factory → editor UI →
TextTool → dblclick edit + history op → property panel → unit tests → e2e →
README + PLAN.md. Sau mỗi cụm chạy `npm run lint && npm run build && npm test`.

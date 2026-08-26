# PLAN GĐ13 — Văn bản nhiều dòng trên canvas

> **Trạng thái:** ✅ Hoàn tất (2026-08-26)
>
> **Phạm vi (2 quyết định đã chốt với user):**
> **(1) Editor đa dòng kiểu GeoGebra** — Enter = xuống dòng, Ctrl/Cmd+Enter = chốt,
> click ngoài = chốt, Esc = hủy;
> **(2) Bỏ hẳn văn bản tự do khỏi export TikZ** (cả 2 chế độ macro/coordinate) —
> text chỉ sống trên canvas + file `.json`. Số đo (độ dài/góc) vẫn xuất như cũ.

---

## 0. Quyết định thiết kế đã chốt

| Vấn đề | Quyết định |
|---|---|
| Cách render nhiều dòng | Tự dựng `<tspan>` bên trong CÙNG MỘT phần tử JXG.Text (can thiệp tại factory) — KHÔNG đổi data model, KHÔNG thêm element phụ ⇒ history/save/load/picker/object-list giữ nguyên |
| Cơ chế tspan | Mỗi dòng 1 tspan: `dy` tương đối (+1.25em) + `dx = −width(dòng trước)` (đo bằng canvas `measureText`) đưa con trỏ về đầu dòng — dy/dx tương đối nên pan/zoom/kéo không phải tính lại |
| Anchor giữa khối | Giữ `anchorY='middle'` của JSXGraph: dòng đầu `dy = −(n−1)/2 × 1.25em` để tâm khối trùng điểm neo; **n=1 đi fast-path render mặc định** ⇒ file cũ/text 1 dòng bất biến |
| Dòng rỗng | Thay bằng nbsp — tspan rỗng không tiêu thụ dy nên baseline sẽ đứng yên |
| Phím editor | `<textarea>` thay `<input>`: Enter xuống dòng, **Ctrl/Cmd/Alt+Enter chốt**, click ngoài chốt, Esc hủy; giữ nguyên Tab nhận gợi ý gõ tắt |
| Chuẩn hóa nội dung | `\r\n`/`\r` → `\n`; trim hai đầu khối; **giữ dòng trống ở giữa** (ý đồ người dùng) |
| Sync lại khi nào | `createText` · `updateTextContent` · replay op `content` · `setStyle({fontSize})` · `rescaleFontSize` (A−/A+ tổng thể) — đủ 5 điểm mutation của text |
| TikZ | Xóa nhánh `\node[anchor=west]` cho elType `text` ở macro.ts + coordinate.ts; skip trước cả `blockComment` (không còn `% --- Văn bản` mồ côi); dọn `latexMathSymbols` thành dead-code |

## 1. Hiện trạng — ràng buộc từ code

| Thực tế | Hệ quả |
|---|---|
| Renderer SVG của JSXGraph chỉ ghi MỘT DOM Text node (`rendNodeText.data = content`, đã đối chiếu source jsxgraph master — không có tspan/`<br>`) | `\n` bị thu thành khoảng trắng ⇒ phải tự render |
| `dy`/`dx` trên tspan là TƯƠNG ĐỐI, còn `x`/`y` là TUYỆT ĐỐI (không theo `<text>` cha khi renderer set lại vị trí) | Chỉ được dùng dy/dx; dx bù = −độ rộng dòng trước |
| Cache `htmlStr` của renderer: chỉ ghi lại khi nội dung đổi; ghi vào node đã detach là vô hại | Giữ node gốc detached nhưng vẫn được renderer cập nhật `.data` ⇒ trả về 1 dòng chỉ cần re-append |
| Mọi tạo/sửa text đi qua factory (`createText`/`updateTextContent`/`setStyle`/replay) | 5 điểm gọi sync là đủ, không phải patch `setText` |
| `escapeLatexText` còn dùng cho nhãn điểm lạ (`macro-repr`) | Giữ lại; chỉ bỏ `latexMathSymbols` |

## 2. Các thay đổi

### 2.1 `src/engine/text-multiline.ts` (mới)
- `normalizeMultiline` (CRLF→LF + trim khối), `splitMultiline`, `LINE_HEIGHT_EM = 1.25`.
- `syncMultilineText(el, content)`: n≤1 → restore DOM Text gốc; n>1 → detach node gốc,
  dựng tspan `dy`/`dx` (width đo bằng offscreen canvas theo computed style của node).

### 2.2 `src/engine/factory.ts`
- `createText` → sync sau `manage`; `updateTextContent` → sync sau `setText`;
  replay op `content` → sync; `setStyle` khi có `fontSize` trên elType `text` → sync;
  `rescaleFontSize` nhánh text → sync (đo lại width theo cỡ mới).

### 2.3 `src/ui/text-editor.ts` + `app.css`
- `<textarea rows=2>` auto-grow theo `scrollHeight` (trần 180px CSS, re-place theo anchor);
  Enter mặc định = xuống dòng, Ctrl/Cmd/Alt+Enter = `commit()`; hint + placeholder mới;
  payload dùng `normalizeMultiline`.

### 2.4 TikZ
- `macro.ts`: `emitTextOrMeasurement` → `emitMeasurement` (bỏ nhánh free-text);
  skip `elType 'text'` trước `blockComment`.
- `coordinate.ts`: tương tự (`emitMeasurementCoord`).
- `names.ts`: xóa `latexMathSymbols` + bảng `LATEX_MATH_SYMBOLS`.
- `context.ts`: `blockComment` chỉ còn POINT_FAMILY vào defLines.

## 3. Tests & kiểm chứng

- Unit mới `tests/text-multiline.test.ts`: normalize (CRLF/trim/giữ dòng trống),
  split, hằng số line-height.
- `exporter.test.ts`: test cũ "escape ký tự LaTeX" → đảo thành "text KHÔNG xuất ra
  TikZ" (assert không còn `anchor=west`/nội dung, cả 2 mode; measurement vẫn xuất).
- `project-io.test.ts`: round-trip content chứa `\n` (kể cả dòng trống giữa khối).
- `tikz-utils.test.ts`: bỏ describe `latexMathSymbols`.
- Golden: regenerate `14-goc-do-tick-text` + `18-text-ky-hieu` × 2 mode (mất `\node`
  chữ + `% --- Văn bản`, giữ nguyên phần hình + số đo).
- E2E `e2e-text.mjs`: Enter→Ctrl+Enter ở các flow cũ; mục mới 4b — gõ 2 dòng
  (Enter xuống dòng, Ctrl+Enter chốt), assert content chứa `\n`, ≥2 tspan
  `data-gd-line` trên SVG, text 1 dòng KHÔNG sinh tspan; save/load giữ `\n` + tspan
  sau load; mục TikZ đảo thành assert KHÔNG có text.
- Regression: vitest 139/139 · lint/build sạch · 8 e2e còn lại + perf-check --assert pass.

## 4. Không làm

- ❌ Auto-wrap theo chiều rộng khung (chỉ ngắt dòng tường minh bằng Enter) ·
- ❌ Rich-text (đậm/nghiêng/màu từng dòng) · ❌ đổi anchor/căn lề (luôn canh trái) ·
- ❌ Multiline cho nhãn điểm/số đo (luôn 1 dòng tự sinh).

## 5. Rủi ro & fallback

- Phụ thuộc internals JSXGraph (`rendNode`, DOM Text con, `htmlStr`) — đã version-pin
  `^1.13.2`; cast cô lập trong `text-multiline.ts`. Fallback nếu measureText lệch font:
  MutationObserver ghi lại `x` tspan theo node cha (không cần thiết ở trạng thái hiện tại).

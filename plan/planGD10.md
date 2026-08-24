# PLAN GĐ10 — Tô màu đa giác (fill toàn bộ diện tích)

> **Trạng thái:** ✅ Hoàn tất — vitest 113 pass (golden mới `17-da-giac-to-mau` × 2 mode);
> e2e-fill pass; regression smoke/history/undo-matrix/tikz/construct/bugbash pass;
> tsc + eslint + build sạch.
>
> **Phạm vi (3 điểm đã chốt với user):** **(1) Chỉ đa giác** — không thêm Màu tô
> cho đường tròn/góc; **(2) Không click-miền-trong để chọn** — để sau; **(3) Khi đang
> chọn, miền tô giữ nguyên màu người dùng** — highlight chỉ viền amber + nét đậm,
> sửa luôn bug "đổi style khi đang chọn → bỏ chọn → màu hoàn ngược".

---

## 0. Quyết định thiết kế đã chốt

| Vấn đề | Quyết định |
|---|---|
| Phạm vi đối tượng | Chỉ `polygon` (single + multi-select lọc els polygon) |
| Palette màu tô | Dùng lại `COLORS` 6 màu có sẵn của panel |
| Opacity khi tô | Nếu `fillOpacity` hiệu lực = 0 → set kèm `0.25` để màu thấy được; còn lại giữ nguyên |
| Highlight chọn | Bỏ nhuộm `fillColor: amber` cho non-point — chỉ viền amber + strokeWidth+1 |
| TikZ theme-hex | `styleColorName` nhận `{allowTheme}` — fill path bypass suppression (hex trong `params.style` là chủ ý user); stroke giữ nguyên hành vi |
| Default khi tạo | KHÔNG bake fill mặc định vào `params.style` — polygon unstyled vẫn export không fill ở macro mode (giữ hành vi hiện tại) |
| Undo | Mỗi lần bấm swatch = 1 op `style` = 1 bước undo (nhất quán stroke hiện tại) |

## 1. Hiện trạng — ràng buộc từ code

| Thực tế | Hệ quả |
|---|---|
| `factory.setStyle` (factory.ts:664) patch visProp + bake `params.style` + push op `style`; replay/instantiate áp lại (939–947, 1081–1085) | Backend fill sẵn sàng 100% — chỉ cần UI gửi đúng patch |
| `fillOpts` (macro-repr.ts:144) / `fillOptsCoord` (coordinate.ts:57) đọc `style.fillColor/fillOpacity` | TikZ export không cần thêm logic, chỉ xử lý suppression theme-hex |
| `DEFAULT_COLORS = ['#2563eb','#1e293b','#3b82f6']` bị chặn `\definecolor` (context.ts:13), palette panel chứa `#2563eb` | Chọn xanh theme làm màu tô → macro mất hẳn `fill=`, coord ra nhầm `blue!20` |
| `applyHighlight` nhuộm `fillColor: amber` nếu visProp có fillColor (pointer-tool.ts:130); `restoreStyle` trả lại từ bản save | Đổi màu khi ĐANG chọn → deselect → màu cũ được vẽ lại trên canvas dù record đúng (bug revert) |
| Panel swatch hiện chỉ gửi `{strokeColor}` cho non-point (property-panel.ts:147) | Thiếu control Màu tô |
| Polygon hit-test chỉ theo biên (picker.ts:148–150) | Giữ nguyên theo quyết định user |

## 2. Các thay đổi

### 2.1 TikZ — màu tô tường minh luôn được xuất
- `context.ts`: `styleColorName(ctx, value, opts?: { allowTheme?: boolean })` — khi
  `allowTheme` thì hex theme vẫn đăng ký `\definecolor{gdcN}` bình thường.
- `macro-repr.ts` `fillOpts` + `coordinate.ts` `fillOptsCoord` gọi với
  `allowTheme: true`.
- Stroke path (`strokeOpts`, `strokeOptsCoord`) giữ nguyên suppression.

### 2.2 SelectionManager — giữ màu tô khi chọn (pointer-tool.ts)
- `applyHighlight`: bỏ nhánh `...(saved.fillColor ? { fillColor: THEME.selection } : {})`
  cho non-point → miền giữ màu user; viền amber + đậm hơn vẫn báo chọn rõ.
- `restoreStyle` giữ nguyên logic restore fillColor (vô hại vì không còn ghi đè).

### 2.3 Property panel — hàng "Màu tô" (property-panel.ts)
- Hàm mới `appendFillColor(els)`: 6 swatch dùng lại `COLORS`;
  click → đọc effective `fillOpacity` (visProp hoặc style), nếu = 0 thì
  `setStyle(el, { fillColor, fillOpacity: 0.25 })` else `{ fillColor }`.
- Swatch active (viền sáng) theo `visProp.fillColor` hiện tại của el.
- Single-select: render khi `type === 'polygon'` (trước Độ mờ tô).
- Multi-select (`renderMulti`): lọc els polygon, có ≥1 thì render hàng Màu tô.
- Label "Màu" → "Màu nét" cho rõ hai hàng.
- CSS `.color-swatch.active` (app.css).

## 3. Tests & kiểm chứng

- Golden: fixture mới `17-da-giac-to-mau` (polygon fill custom `#ff0000`@0.35 +
  polygon fill theme-blue `#2563eb`) — sinh golden cả macro/coord bằng `vitest -u`;
  golden cũ phải bất biến.
- Unit exporter: `\definecolor{gdcN}{RGB}{37,99,235}` + `fill=gdcN` cho `#2563eb`;
  opacity-only; stroke theme-hex vẫn KHÔNG emit definecolor (regression).
- Unit io round-trip: `params.style.fillColor/fillOpacity` sống qua serialize/parse.
- E2E `scripts/e2e-fill.mjs` (pattern `window.__geoDraw`): vẽ tam giác → set fill →
  assert visProp + record.params.style + undo/redo + reload .json + chuỗi TikZ chứa `fill=`.

## 4. Không làm

- ❌ Màu tô cho circle/angle · ❌ click miền trong để chọn · ❌ polygon borders styling ·
- ❌ bake default fill khi tạo polygon.

## 5. Thứ tự thực hiện

TikZ (2.1) → SelectionManager (2.2) → Property panel (2.3) → Tests (3) → README,
chạy `npm run lint && npm run build && npm test` sau mỗi cụm thay đổi chính.

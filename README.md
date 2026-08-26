# GeoDraw v2 — Vẽ hình học phẳng → TikZ/tkz-euclide

Ứng dụng web vẽ hình học phẳng 2D theo hướng GeoGebra Geometry: vẽ, dựng hình,
đo đạc trên canvas JSXGraph rồi **xuất mã TikZ/tkz-euclide** đưa thẳng vào LaTeX.
Kèm preview biên dịch ngay trong app (chế độ tọa độ).

## Tính năng

- **Vẽ**: điểm, đoạn thẳng, đường thẳng, tia, đường tròn (tâm–điểm / qua 3 điểm),
  cung qua 3 điểm, đa giác, góc, văn bản.
- **Chỉnh sửa văn bản ngay trên canvas (GĐ11 + GĐ13)**: tool Văn bản mở overlay
  inline kiểu GeoGebra — 5 mức cỡ chữ (T/S/N/L/XL), popup gợi ý khi gõ tắt (tg→△,
  goc→∠, vg→⊥…), bảng 9 ký hiệu toán THCS (° ∠ △ ∽ ⊥ ∥ ⌒ ≅ ⊙); **nhiều dòng**:
  Enter xuống dòng, Ctrl+Enter chốt, tự căn tâm khối tại điểm neo; double-click
  tool Chọn sửa chữ đã viết; undo/redo nội dung (`op content`).
- **TikZ không xuất văn bản tự do (GĐ13)**: chữ chỉ sống trên canvas + dự án
  `.json`; số đo độ dài/góc vẫn xuất như cũ.
- **Tô màu đa giác (GĐ10)**: hàng *Màu tô* trong panel thuộc tính đổ màu toàn bộ
  diện tích tam giác/đa giác (kèm *Độ mờ tô*); tô lúc đang 0% tự nâng lên 25% để thấy
  màu; multi-select tô đồng loạt; undo/redo từng lần tô; lưu cùng dự án `.json`;
  export TikZ luôn phát `\definecolor` + `fill=` kể cả khi chọn đúng màu xanh theme.
- **Mẫu hình có sẵn**: nút hình khối ở header chèn nhanh 3 hình chuẩn — tam giác nhọn
  nội tiếp (O) + 3 đường cao, tam giác vuông tại A + đường cao AH (tự zoom 200%),
  đường tròn (O,R) + 2 tia tiếp tuyến từ S — kèm dấu góc vuông ở chân cao; chèn =
  1 đơn vị undo (Ctrl+Z trả nguyên hình cũ), xuất TikZ có `\tkzMarkRightAngle`.
- **Dựng**: giao điểm, trung điểm, trung trực, vuông góc, đường cao, song song,
  phân giác, tiếp tuyến (ngoài vòng → 2 tuyến; trên vòng → 1; trong vòng → báo lỗi thân thiện).
- **Đo & ký hiệu**: số đo góc, độ dài đoạn, dấu góc vuông, dấu bằng cạnh (tick marks).
- **Icon kiểu GeoGebra**: toàn bộ 19 tool + panel đối tượng dùng SVG tự vẽ mô tả đúng
  phép dựng (đầu vào xám / kết quả xanh) — hoạt động cả offline, không cần CDN.
- **Zoom**: lăn chuột = phóng to/thu nhỏ **ngay tại con trỏ** (như GeoGebra), hỗ trợ
  Ctrl+lăn (pinch trackpad); kèm nút ±/Fit và hiển thị % zoom.
- **Cỡ chữ tổng thể**: cụm A−/[100%]/A+ ở header nhân lên mọi chữ trên canvas (nhãn điểm,
  văn bản, số đo) kể cả chữ tạo sau đó; lưu cùng dự án `.json` (`fontScale`).
- **Kéo nhãn điểm**: ở tool Chọn, bấm–kéo trực tiếp nhãn A/B/C… đặt lại vị trí hiển thị
  (điểm gốc đứng yên); vị trí tạm trong phiên làm việc, undo/mở file trả về mặc định.
- **Smart-pick kiểu GeoGebra**: ưu tiên điểm có sẵn → giao điểm tiềm năng → bám đối tượng;
  kéo điểm lan truyền đúng đồ thị phụ thuộc.
- **Undo/redo đầy đủ** (Ctrl+Z/Y) — kể cả xóa cascade; lưu/mở dự án `.json`; export SVG/PNG.
- **Panel TikZ 2 chế độ**: `macro` (tkz-euclide) và `coordinate` (pure TikZ), tùy chọn
  standalone/comment/nhãn/số đo/scale, copy · tải `.tex` · biên dịch preview.

## Bắt đầu

Yêu cầu: **Node.js ≥ 20**. Muốn biên dịch kiểm chứng file `.tex` macro-mode trên máy
cần **MiKTeX/TeX Live có `pdflatex` + gói `tkz-euclide`** (tùy chọn — app chạy không cần).

```bash
npm install
npm run dev        # dev server Vite
npm run build      # tsc --noEmit + vite build → dist/
npm run preview    # serve dist/ ở :4173
npm test           # vitest unit + golden-file TikZ
npm run lint       # eslint
```

### Chạy bộ E2E (Playwright)

Cần server đã chạy (`npm run preview`, mặc định `http://localhost:4173/`; đổi qua biến
`BASE_URL`). Mỗi script là một kịch bản độc lập, exit-code 0 = pass:

```bash
BASE_URL=http://localhost:4173/ node scripts/e2e-smoke.mjs        # dựng hình cơ bản + kéo-dẫn-đường
node scripts/e2e-construct.mjs                                    # 8 phép dựng + đo + rename
node scripts/e2e-history.mjs                                      # undo/redo + save/load + export
node scripts/e2e-undo-matrix.mjs                                  # ma trận 19 elType × undo từng bước
node scripts/e2e-tikz.mjs                                         # panel TikZ + preview TikZJax
node scripts/e2e-fill.mjs                                         # tô màu đa giác + undo/save/TikZ fill
node scripts/e2e-text.mjs                                         # tool Văn bản GĐ11+13: đa dòng, sửa ký hiệu, undo + TikZ không chữ
node scripts/e2e-responsive.mjs                                   # layout 375px & desktop
node scripts/e2e-bugbash.mjs                                      # nhánh suy biến + edge cases
node scripts/perf-check.mjs --objects=150 --assert                # benchmark pick/drag/load/undo
```

## Phím tắt

Phím tool (bấm phím thường, đọc trực tiếp từ `src/tools/registry.ts`):

| Phím | Tool | Phím | Tool |
|---|---|---|---|
| `V` | Chọn / Di chuyển | `I` | Giao điểm |
| `P` | Điểm | `M` | Trung điểm |
| `S` | Đoạn thẳng | `B` | Đường trung trực |
| `L` | Đường thẳng | `U` | Đường vuông góc |
| `R` | Tia | `H` | Đường cao |
| `C` | Đường tròn (tâm–điểm) | `D` | Đường song song |
| `O` | Đường tròn qua 3 điểm | `F` | Phân giác |
| `A` | Cung tròn | `K` | Tiếp tuyến |
| `G` | Đa giác | `N` | Góc (cánh–đỉnh–cánh) |
| `T` | Văn bản | | |

Lệnh chung: `Ctrl+Z` hoàn tác · `Ctrl+Y` làm lại · `Ctrl+S` lưu dự án · `Ctrl+O` mở dự án ·
`Ctrl+D` nhân bản · `Ctrl+A` chọn tất cả · `Delete` xóa chọn · `Esc` hủy thao tác đang dở /
đóng menu · `Enter` chốt đa giác/góc. Trên canvas: Shift+kéo = pan, lăn chuột = zoom tại
con trỏ (Ctrl+lăn = pinch trackpad), kéo phải chuột phải = context menu.

## Kiến trúc tóm tắt

Chi tiết đầy đủ trong [`PLAN.md`](PLAN.md). Cấu trúc `src/`:

```
engine/   board.ts (wrapper JSXGraph, wheel-zoom tại con trỏ), factory.ts (mọi tạo/xóa/sửa đi qua đây),
          history.ts (op-log replay-rebuild cho undo/redo/save), naming.ts (pool tên A,B,C…)
tools/    base-tool.ts (state machine nhiều bước), registry.ts (19 tool), picker.ts
          (smart-pick có prefilter O(k²)), preview.ts (overlay nháp)
tikz/     exporter hàm thuần (records+resolver) · mappings · options — 2 chế độ macro/coordinate
io/       project-io (.json), image-export (SVG/PNG)
ui/       toolbar, object-list, property-panel, context-menu, tikz-panel, shortcuts,
          icons/ (bộ SVG tool tự vẽ kiểu GeoGebra — không phụ thuộc Font Awesome)
```

Nguyên tắc chính:

1. **Construction graph** — mọi đối tượng là nút phụ thuộc; kéo điểm tự do để JSXGraph
   tính lại toàn bộ chuỗi phụ thuộc.
2. **Một lối đi qua factory** — tạo/xóa/style/rename đều ghi op vào history ⇒ undo/redo =
   replay log; save = serialize trạng thái; load = gieo lại log nền.
3. **Exporter là hàm thuần** `(records, resolver, options) → string` — golden-file test
   15 hình × 2 chế độ khóa đầu ra.

## Ghi chú về TikZ & giấy phép

- **Chế độ macro** (`tkz-euclide`) đã kiểm chứng compile sạch với **pdflatex / MiKTeX 26.2 /
  tkz-euclide 5.13c** (15/15 hình golden, 2026-08-23). Preamble sinh ra pin phiên bản gói.
- **Preview trong app chỉ dùng chế độ coordinate** vì TikZJax không bundle tkz-euclide.
- Preview dùng [@rod2ik/tikzjax](https://github.com/rod2ik/tikzjax) (**GPL-3.0**) qua
  **lazy-load CDN lúc bấm "Biên dịch"** — không bundle vào dist, không ảnh hưởng giấy phép
  phần còn lại của app. Offline hoặc CDN chặn → hiện thông báo lỗi, copy/download vẫn dùng được.
- Font Awesome load qua CDN chỉ còn dùng cho icon chrome (header/panel/menu); icon tool
  vẽ + panel đối tượng là **SVG inline** — app dùng được đầy đủ khi offline.

## Roadmap (hoãn từ GĐ5)

- Touch gesture sâu: long-press mở context menu, `pointercancel` cho luồng tool,
  double-tap đóng đa giác/góc (hiện có pan 1 ngón + pinch-zoom của JSXGraph).
- Accessibility: aria-label cho nút icon-only, focus-visible, role="menu" + arrow-key cho
  context menu, live-region cho status bar.
- Khác: Font Awesome self-host, modal thay `window.confirm`, ảo hóa object-list >500 obj.

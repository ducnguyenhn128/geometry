# PLAN — GeoDraw v2: Ứng dụng vẽ hình học phẳng → tkz-euclide

> **Trạng thái:** 🔨 Đang triển khai — cập nhật tiến độ ngay trong file này sau mỗi phiên làm việc.
>
> Legend: ⬜ chưa làm · 🔨 đang làm · ✅ xong · ⏸ tạm dừng
>
> **Tiến độ tổng:** GĐ0–GĐ1 ✅ → GĐ2 tiếp theo

## 1. Mục tiêu

1. Vẽ hình học phẳng 2D trên web, trải nghiệm hướng tới GeoGebra Geometry.
2. Dựng được: phân giác, đường cao, song song, trung điểm, tiếp tuyến (+ giao điểm, trung trực, vuông góc, đường tròn/cung qua 3 điểm, hiển thị đo góc/độ dài).
3. Xuất data TikZ/tkz-euclide (chế độ macro dựng hình + chế độ tọa độ), preview biên dịch trong app qua TikZJax.

## 2. Công nghệ đã chốt

| Thành phần | Lựa chọn | Ghi chú |
|---|---|---|
| Ngôn ngữ | TypeScript 5 (strict) | |
| Build | Vite (vanilla-ts) | |
| Engine | JSXGraph 1.13.x | Construction graph, drag-recompute, snap, touch. MIT/LGPL |
| Render | SVG (renderer mặc định JSXGraph) | Serialize SVG khi export |
| Preview TikZ | @rod2ik/tikzjax (lazy-load qua CDN) | GPL-3.0 ⚠️ — không bundle, load CDN |
| Icons/CSS | Font Awesome + CSS refactor từ prototype | |
| Test | Vitest (unit) + Playwright (E2E, giai đoạn sau) | |

## 3. Nguyên lý kiến trúc

- **Construction graph**: mọi đối tượng là node phụ thuộc; kéo điểm tự do → toàn bộ phụ thuộc tính lại (JSXGraph đảm nhiệm).
- **Mọi tạo/xóa đi qua `factory.ts`** và ghi vào `construction-log.ts` → undo/redo = truncate/replay log; save/load = serialize log.
- **Tool = state machine nhiều bước** (`steps`), có preview overlay + hint status bar.
- **Exporter 2 chế độ**: `macro` (mặc định, xuất intent dạng macro tkz-euclide) / `coordinate` (số thuần). Free point luôn xuất `\tkzDefPoint(x,y){A}`. JSXGraph dùng trục y-hướng-lên → không bị lỗi lật dọc như prototype cũ.

Bảng map chính exporter ↔ tkz-euclide:

| Phép dựng | Macro tkz-euclide |
|---|---|
| Trung điểm | `\tkzDefMidPoint(A,B)` |
| Phân giác | `\tkzDefLine[bisector](B,A,C)` |
| Song song | `\tkzDefLine[parallel=from P](A,B)` |
| Vuông góc / đường cao | `\tkzDefLine[orthogonal=from B](A,C)` + `\tkzInterLL` |
| Trung trực | vuông góc tại midpoint |
| Tiếp tuyến | macro tangent tương ứng (kiểm chứng manual v5) |
| Đường tròn (O,A) / ngoại tiếp | `\tkzDrawCircle(O,A)` / `\tkzDrawCircumCircle(A,B,C)` |

Cấu trúc source:

```
src/
├── main.ts                 # bootstrap
├── engine/
│   ├── board.ts            # wrapper initBoard: grid, axes, pan/zoom wheel, snap
│   ├── factory.ts          # createPoint/Midpoint/Bisector/Tangent... + auto-label
│   ├── construction-log.ts # log tuần tự phép dựng → undo/redo + save/load
│   └── naming.ts           # đặt tên đệ quy tránh trùng
├── tools/
│   ├── base-tool.ts        # interface: onPointerDown/Move/Up, steps, hint, cursor
│   ├── drawing/            # point, segment, line, ray, circle, arc, polygon, angle, text
│   ├── construct/          # midpoint, perp-bisector, perpendicular, altitude,
│   │                       # parallel, bisector, tangent, intersect
│   └── select.ts           # chọn đơn/nhiều, move, delete, duplicate, context menu
├── tikz/
│   ├── exporter.ts         # duyệt construction-log → sinh mã
│   ├── mappings.ts         # bảng map element-type → macro tkz-euclide
│   └── options.ts          # standalone, comments, colors, scale, unit…
├── tikzjax-preview.ts      # lazy load WASM, worker, cache kết quả
├── io/                     # save/load .json project, export PNG/SVG, clipboard
├── ui/                     # toolbar, property panel, object-list panel, modals, shortcuts
└── styles/
```

## 4. Scope bộ công cụ v1

- **Vẽ**: điểm, đoạn thẳng, đường thẳng, tia, đa giác, đường tròn (tâm–điểm / qua 3 điểm), cung qua 3 điểm, đánh dấu góc, văn bản.
- **Dựng**: giao điểm 2 đối tượng, trung điểm, trung trực, vuông góc, đường cao, song song, phân giác, tiếp tuyến (ngoài/tại điểm trên vòng).
- **Hiển thị đo**: giá trị góc, độ dài cạnh, dấu góc vuông, dấu bằng cạnh.
- **Tương tác kiểu GeoGebra**: smart-pick (snap lên đối tượng/giao điểm), drag lan truyền, style panel, đổi tên nhãn, object-list panel (thay cho khái niệm layer cũ).

## 5. Các giai đoạn & tiến độ

### GĐ0 — Scaffold ✅
- [x] Lưu PLAN.md
- [x] git repo mới, commit nguyên trạng prototype
- [x] Chuyển prototype sang `docs/prototype/` (thư mục `assets/` rỗng → đã xóa)
- [x] Init Vite 8 + TS strict + Vitest + ESLint/Prettier + JSXGraph 1.13.2
- [x] `engine/board.ts`: wrapper initBoard — grid, axes, pan (Shift+drag), zoom wheel tới con trỏ, toggle snap/grid/axes, pointerWorldPosition (snap theo bước lưới)
- [x] Shell HTML tối giản tái sử dụng design cũ (header/canvas/status bar/sidebar placeholder)
- [x] Kiểm chứng: `tsc --noEmit`, `vite build`, `vitest run`, `eslint` sạch; smoke test preview server HTTP 200
- **Nghiệm thu:** đạt — dev/preview chạy, canvas JSXGraph pan/zoom hoạt động.

Ghi chú kỹ thuật GĐ0:
- d.ts của JSXGraph khai thiếu một số API (`zoomAllPoints` có sẵn, `defaultAxes` cần cast sang element, board attr `snapToGrid` không có trong type) → các cast được cô lập trong `board.ts`.
- Package jsxgraph không export css qua field `exports` → copy `jsxgraph.css` vào `src/styles/`.
- Grid của JSXGraph gồm 2 curve `elType: 'grid'` (major/minor) → toggle visibility phải duyệt cả hai.
- Board không phát event `'update'` → hiển thị % zoom tự cập nhật qua wheel listener + nút zoom.

### GĐ1 — Tools cơ bản ✅
- [x] Factory + auto-label A, B, C… (`factory.ts` + `naming.ts`: pool tên chung, trả tên về pool khi xóa)
- [x] Tools: điểm, đoạn thẳng, đường thẳng, tia, đường tròn (tâm–điểm), đường tròn 3P, cung 3P, đa giác, góc, văn bản — registry 11 tools + phím tắt v/p/s/l/r/c/o/a/g/n/t
- [x] Smart-pick: ưu tiên điểm có sẵn → giao điểm tiềm năng (tự tính từ primitives) → đối tượng (glider); snap marker
- [x] Select/move/delete cascade + duplicate Ctrl+D (điểm/văn bản tự do); preview overlay cho tool nhiều bước; hint trạng thái; object-list panel
- **Nghiệm thu:** đạt — e2e smoke Playwright (`scripts/e2e-smoke.mjs`): dựng tam giác ABC + đoạn + đa giác + góc + đường tròn ngoại tiếp + cung/văn bản; kéo A → góc đổi theo; kéo điểm cha → R ngoại tiết đổi; xóa A cascade 12→8 đối tượng; 0 lỗi runtime. `tsc`/`eslint`/`vitest` (17/17)/`build` sạch.

Ghi chú kỹ thuật GĐ1:
- Drag tận dụng native JSXGraph: khi tool ≠ pointer thì mọi element bị `fixed:true` (chặn drag vô tình làm hỏng hình) — muốn kéo phải đang ở tool Chọn/Di chuyển.
- Smart-pick tự tính giao điểm tiềm năng từ primitives (segment/line/ray/circle/arc/cạnh đa giác); bỏ qua cặp đối tượng có chung cha để tránh giao điểm suy biến.
- `GeometryFactory.remove()` xóa đệ quy theo cây phụ thuộc (`childElements`) và mark removed trong construction-log (chuẩn bị cho GĐ3 undo).
- Expose `window.__geoDraw.factory` cho e2e/debug console.
- ESLint: config block riêng cho `scripts/**/*.mjs` với globals node+browser.

### GĐ2 — Constructions ⬜
- 8 phép dựng: giao điểm, trung điểm, trung trực, vuông góc, đường cao, song song, phân giác, tiếp tuyến
- Test-matrix drag cho từng phép; style panel (màu/nét/đứt/fill); đổi tên nhãn
- Hiển thị đo: giá trị góc, độ dài, dấu góc vuông, tick marks
- **Nghiệm thu:** hình chuẩn đề thi (tam giác + 3 đường cao + phân giác + trung tuyến) vẽ <1 phút, drag ổn định.

### GĐ3 — Undo/Redo + IO ⬜
- Command/construction-log; Ctrl+Z/Y đầy đủ; save/load `.json`; context menu hoàn chỉnh; export PNG/SVG từ SVG DOM
- **Nghiệm thu:** undo/redo mọi loại thao tác không lỗi; save→load tái tạo 100%.

### GĐ4 — TikZ exporter v2 ⬜
- `mappings.ts` 2 chế độ macro/coordinate; options modal; golden-file tests (~15 hình mẫu)
- Tích hợp TikZJax preview (lazy-load WASM, worker pool, cache)
- **Nghiệm thu:** copy mã → Overleaf compile sạch lần đầu; preview trong app đúng hình.

### GĐ5 — Polish/QA ⬜
- Touch, responsive, performance (>100 obj), bug-bash checklist, README
- **Nghiệm thu:** checklist thao tác chính pass hết.

**Ước lượng tổng:** ~4–6 tuần (1 dev full-time).

## 6. Rủi ro & biện pháp

| Rủi ro | Biện pháp |
|---|---|
| Cú pháp tkz-euclide đổi giữa phiên bản | Pin version trong preamble sinh ra; golden-file test chốt output |
| Tiếp tuyến suy biến (điểm trong/trên vòng) | Tool kiểm tra vị trí trước, báo lỗi thân thiện |
| TikZJax nặng (~15MB WASM) + GPL | Lazy-load khi bấm "Biên dịch"; load CDN; fallback copy/download |
| Nhãn user đặt trùng auto-counter | `naming.ts` cấp phát từ một pool chung |
| JSXGraph style mặc định xấu | Theme layer: bảng attribute defaults riêng |

## 7. Nhật ký tiến độ

| Ngày | Việc done | Ghi chú |
|---|---|---|
| 2026-08-23 | Chốt plan, lưu PLAN.md | Bắt đầu GĐ0 |
| 2026-08-23 | **GĐ0 xong**: git repo, prototype → docs/prototype, Vite+TS+Vitest+ESLint+JSXGraph, GeoBoard wrapper, shell HTML/CSS | tsc/vitest/eslint/build sạch; smoke test preview 200. Bước tiếp: GĐ1 tools cơ bản |
| 2026-08-23 | **GĐ1 xong**: factory + auto-label, 11 tools vẽ, smart-pick (giao điểm tiềm năng), select/move/delete cascade + duplicate Ctrl+D, toolbar/object-list/shortcuts, e2e smoke Playwright | Drag kiểm chứng bằng native JSXGraph (fixed toggle theo tool). Bước tiếp: GĐ2 constructions |

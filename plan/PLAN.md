# PLAN — GeoDraw v2: Ứng dụng vẽ hình học phẳng → tkz-euclide

> **Trạng thái:** 🔨 Đang triển khai — cập nhật tiến độ ngay trong file này sau mỗi phiên làm việc.
>
> Legend: ⬜ chưa làm · 🔨 đang làm · ✅ xong · ⏸ tạm dừng
>
> **Tiến độ tổng:** GĐ0–GĐ4 ✅ → GĐ5 ✅ → GĐ6 ✅ → GĐ7 ✅ → GĐ8 ✅ → GĐ9 ✅ → GĐ10 ✅ → **GĐ11 ✅ Hoàn tất** (2026-08-25)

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

### GĐ2 — Constructions ✅
- [x] 8 phép dựng: giao điểm, trung điểm, trung trực, vuông góc, đường cao, song song, phân giác, tiếp tuyến (`engine/factory.ts` + `tools/construct/`)
- [x] Style panel (màu/nét/đứt/fill/ẩn-hiện) + đổi tên nhãn (`ui/property-panel.ts`, `naming.ts: takeSpecific/rename`)
- [x] Hiển thị đo: độ dài đoạn, giá trị góc, dấu góc vuông, tick marks (`factory.ts: createLengthMeasurement/createAngleMeasurement/createTickMark`)
- **Nghiệm thu:** đạt — `scripts/e2e-construct.mjs`: tam giác ABC + 3 đường cao + trung trực + trung điểm + vuông góc + song song + phân giác + giao điểm + tiếp tuyến (điểm ngoài → 2 tiếp tuyến) + đo độ dài/góc + tick mark + đổi tên nhãn; kéo điểm → các phép dựng phụ thuộc (vuông góc ⟂BC) tính lại đúng. `tsc`/`eslint`/`vitest` (19/19)/`build` sạch; `e2e-smoke.mjs` (GĐ1) vẫn pass.

Ghi chú kỹ thuật GĐ2:
- **`getAttribute('name')` không phản ánh tên sau khi đổi** — JSXGraph cập nhật `element.name` (+ `board.elementsByName`) khi `setAttribute({name})`, nhưng KHÔNG đồng bộ lại `visProp.name` (nơi `getAttribute('name')` đọc) → phải đọc `element.name` trực tiếp ở mọi nơi hiển thị/so sánh tên (naming registry, object-list, property panel). Bug thật, phát hiện qua e2e (đổi tên A→P không nhận ra).
- **SmartPicker thiếu elType GĐ2** — `POINT_EL_TYPES`/`CURVE_EL_TYPES` (picker.ts) và `elementToPrimitive`/`isCurveElement`/`isPointElement` (element-primitive.ts) chỉ liệt kê elType GĐ1, thiếu `midpoint` (điểm) và `perpendicular/parallel/bisector/tangent/tangentto` (đường) → các đối tượng GĐ2 không thể click-chọn/tạo giao điểm được. Đã bổ sung đầy đủ; đây là bug thật (không phải chỉ thiếu test), ảnh hưởng cả PointerTool chọn đối tượng lẫn IntersectTool.
- Tiếp tuyến: điểm trên vòng dùng `tangent` (glider/point trùng conic → polar = tiếp tuyến thật); điểm ngoài dùng `tangentto` (polar ∩ conic → 2 điểm tiếp xúc → 2 tiếp tuyến); điểm trong → lỗi thân thiện, không tạo. JSXGraph `tangent` với điểm KHÔNG nằm trên đường tròn chỉ cho ra đường polar (không phải tiếp tuyến thật) — phải phân loại theo khoảng cách tâm trước khi chọn macro.
- `createPerpendicular`/`createParallel`/`createAngleBisector` đều dùng `board.create(...)` với type string không có trong d.ts (`tangentto`) — an toàn nhờ overload generic đầu tiên của `Board.create<T>(elementType: string, ...)` trong `jsxgraph/distrib/index.d.ts`, cùng cách `circumcirclearc` đã dùng ở GĐ1.
- Trung trực = trung điểm (managed) + `perpendicular` qua trung điểm, dùng 1 đường AB ẩn (`visible:false`, không managed) làm hướng — JSXGraph tự cascade xóa đường ẩn này khi xóa A hoặc B (đi qua `childElements` thật của board, không phải qua `record.parentIds` của ta).
- Đường cao = đoạn đỉnh–chân, chân là `intersection` giữa `perpendicular` ẩn và cạnh đối — record cho chân/đoạn dùng `parentIds: [vertex, side]` (ý nghĩa hình học) chứ không phải id của đường vuông góc ẩn.
- Dấu bằng cạnh dùng 1 `JXG.Curve` duy nhất với `updateDataArray` override (functional data-plot) thay vì nhiều đoạn con — 1 phần tử managed, cascade/xóa đơn giản.
- e2e-construct: bấm chọn "đường" (không phải điểm) bắt buộc tránh đúng-điểm-vừa-tạo (vd trung điểm luôn ở t=0.5 của đoạn bất kể bấm đâu) và tránh vùng bị các đường vô hạn khác (⟂/∥/phân giác qua cùng 1 đỉnh) quét qua — đường tròn/tiếp tuyến test đặt ở góc riêng, dựng trước các đường vô hạn khác.

### GĐ3 — Undo/Redo + IO ✅
- Plan chi tiết: **`planGD3.md`** (replay-rebuild · save chỉ trạng thái · nút ở header)
- Command/construction-log; Ctrl+Z/Y đầy đủ; save/load `.json`; context menu hoàn chỉnh; export PNG/SVG từ SVG DOM
- **Tiến độ:** B1 ✅ · B2 ✅ · B3 ✅ · B4 ✅ · B5 (Export PNG/SVG) ✅ · B6 (nghiệm thu tổng) ✅
- **Nghiệm thu:** đạt — `scripts/e2e-undo-matrix.mjs`: hình mẫu 31 đối tượng phủ đủ 19/19 elType; undo từng bước −1 đều mỗi bước → rỗng + pool tên reset; redo đủ số bước + records deep-equal ban đầu; duplicate/kéo glider undo đúng vị trí. `tsc`/`eslint`/`vitest` (40/40)/`build` sạch; cả 4 e2e pass.

Ghi chú kỹ thuật GĐ3 (chi tiết đầy đủ trong `planGD3.md`):
- Replay-rebuild: 1 code path duy nhất cho mọi op; squash create→remove liền kề (giao điểm thăm dò về net-zero), coalesce move (1 gesture kéo = 1 op), batch xóa cascade đếm độ sâu — chỉ bracket ngoài cùng commit.
- Sau load file gieo baseline create-ops → undo hành động đầu quay về đúng trạng thái đã mở.
- Label/text JSXGraph mặc định render overlay HTML NGOÀI `<svg>` → đổi mặc định `display:'internal'`; strip foreignObject khi serialize để raster PNG không bị tainted canvas.
- Bug thật cuối GĐ3: JSXGraph KHÔNG có elType `ray` — tia tạo bằng `line` với `straightFirst:false, straightLast:true` (record giữ elType `ray`, jxgType `line`), phát hiện qua e2e-undo-matrix.

### GĐ4 — TikZ exporter v2 ✅
- Plan chi tiết: **`planGD4.md`** (exporter hàm thuần records+resolver · preview chỉ coordinate-mode do TikZJax không bundle tkz-euclide · panel phải)
- `mappings.ts` 2 chế độ macro/coordinate; options panel; golden-file tests (~15 hình mẫu × 2 mode)
- Tích hợp TikZJax preview (lazy-load CDN, cache, error state)
- **Tiến độ:** B0–B5 ✅ toàn bộ
- **Nghiệm thu:** đạt — 15/15 golden macro pdflatex compile sạch (MiKTeX 26.2 / tkz-euclide 5.13c); preview TikZJax SVG thật qua CDN; tsc/eslint/vitest 94/build sạch; 5/5 e2e pass.

### GĐ5 — Polish/QA ✅
- Plan chi tiết: **`planGD5.md`** (perf · responsive · bug-bash · README; touch gesture & a11y sâu HOÃN)
- Performance (>150 obj), responsive 375px→desktop, bug-bash checklist, README
- **Tiến độ:** B0–B5 ✅ toàn bộ
- **Nghiệm thu:** đạt — pick p95 **0.2ms** @150 obj (mục tiêu <5ms), load ≤1s, undo ≤500ms;
  layout tốt 375px & 1280px; checklist bug-bash pass hết (`docs/bugbash-GD5.md`);
  tsc/eslint/vitest 94/build sạch; 7/7 e2e + perf-check --assert pass.

Ghi chú kỹ thuật GĐ5 (chi tiết trong `planGD5.md`, `docs/perf-GD5.md`):
- Baseline đã nhanh hơn kỳ vọng (pick p95 0.6ms @150) ⇒ B1 giữ các tối ưu rủi ro thấp đã
  chốt, bỏ cache xuyên-move và setInteractivity-diff.
- B1 thắng lợi: single-build maps+primitives/pick (trước 2 lần), prefilter candidates trước
  pair-wise O(n²)→O(k²) với chứng minh không false-negative (ngưỡng tol·1.5), rAF-coalesce
  pointermove, coalesced UI refresh (N notify → 1 render). Kết quả giống hệt baseline
  (hit distribution identical) — 5 e2e cũ pass ngay.
- Responsive: port prototype ≤1024/≤768; mobile sidebar overlay slide-in (body class,
  Esc/click-ngoài đóng), `100dvh`, touch target ≥40px. 2 bug vỡ layout phát hiện qua
  e2e-responsive: `.header-center/.header-right` thiếu `min-width:0` gây tràn ngang,
  sidebar translateX(105%) tạo vùng cuộn → `.main-content{overflow:hidden}` clip.
- Bug-bash bắt 1 bug thật: lỗi thân thiện của tool (tiếp tuyến điểm-trong, 3 điểm thẳng hàng)
  bị `reset()` ghi đè bằng hint ngay sau `setStatus` ở 4 tool → chuyển setStatus xuống sau reset.
- `__geoDraw` thêm `pickAt(x,y)` (perf script) + `screenToWorld(sx,sy)`; perf-check đo
  p50/p95/max pick, rAF-delta khi kéo, save/load/undo, tham số `--objects`.

### GĐ7 — Pan bằng kéo chuột + Điều chỉnh cỡ chữ ✅
- Plan chi tiết: **`planGD7.md`** (2 tính năng chốt: pan + font size)
- **(1) Pan**: kéo vùng trống ở tool Chọn (không Shift) + chuột giữa ở mọi tool; thuật toán `setBoundingBox(bb, true, 'update')` dịch thuần, giữ % zoom; pointer capture; cursor `grabbing`; cập nhật coord real-time
- **(2) Font size**: nút A−/A+ trong property panel cho điểm/text/measurement; điểm áp fontSize lên label con; giới hạn [8, 36]
- **Tiến độ:** B0–B5 ✅ toàn bộ (B4–B5 chốt trong phiên GĐ9-B0)
- **Nghiệm thu:** đạt — e2e-gd7 pass (pan drift ≈0, font per-object + clamp + undo/save-load); regression 8/8 e2e cũ + e2e-tikz + perf-check --assert pass; vitest 99; tsc/eslint/build sạch

### GĐ8 — Mẫu hình có sẵn (Templates) ✅
- Plan chi tiết: **`planGD8.md`** (3 mẫu chốt với user: replace-first + confirm · đoạn tiếp tuyến · dấu vuông ở chân cao · dropdown header)
- `src/templates/index.ts` registry 3 builder gọi thuần factory → chèn = 1 batch undo;
  `factory.createRightAngleMark` (angle + `role:'right-angle'`); exporter 2 mode nhận diện
  right-angle (role hoặc deg≈90°) → `\tkzMarkRightAngle` / ô vuông; golden 16 ×2 mode
- **Tiến độ:** B0–B5 ✅ toàn bộ
- **Nghiệm thu:** đạt — e2e-gd8 pass (T1 17 obj · T2/T3 10 obj · undo 1 lần trả nguyên hình cũ · OA=OB=3.0000);
  vitest 99; tsc/eslint/build sạch; 8/8 e2e cũ + e2e-gd8 + perf-check --assert pass.

Ghi chú kỹ thuật GĐ8 (chi tiết + 2 bug thật trong `planGD8.md`):
- JSXGraph angle mặc định `orthoType:'square'` + sensitivity 1° → góc ≈90° tự vẽ ô vuông;
  dấu vuông chỉ cần radius cố định + `params.role` để exporter phân biệt.
- Dropdown header TÁI DỤNG instance `ContextMenuUI` của canvas — 2 instance song song
  làm e2e cũ strict-mode fail.
- T3 vẽ đoạn tiếp tuyến: điểm tiếp xúc tính giải tích (x=R²/d) đặt CHÍNH XÁC trên vòng
  (e2e khẳng định |OA|=R trong 1e-6) — tradeoff điểm tĩnh đã chốt với user.

### GĐ9 — Cỡ chữ tổng thể (hệ số nhân) + Kéo nhãn điểm ✅
- Plan chi tiết: **`planGD9.md`** (5 quyết định chốt với user: chỉ canvas · hệ số nhân ·
  persist file · kéo tạm nhãn điểm · không vào undo history)
- **(1) Cỡ chữ tổng thể**: cụm A−/[100%]/A+ ở header, presets [75→200%] clamp [50–300%];
  nhân lên mọi chữ canvas (nhãn điểm qua label con / text / measurement) kể cả chữ tạo sau;
  BAKE kết quả vào `record.params.style.fontSize` để replay/save-load không reset;
  file `.json` thêm trường optional `fontScale` (omit khi = 1, backward-compatible)
- **(2) Kéo nhãn điểm**: board `ignoreLabels:false` + `POINT_ATTRS.label.fixed:false`;
  `SmartPicker.pickLabelAt` (bbox DOM `<text>`) chặn pan/deselect khi bấm vào nhãn ở tool
  Chọn; vị trí kéo tạm trong session (`relativeCoords` của JSXGraph), undo/load trả mặc định
- **Tiến độ:** B0–B5 ✅ toàn bộ (B0 = chốt nốt tồn đọng e2e/nghiệm thu GĐ7)
- **Nghiệm thu:** đạt — e2e-gd9 pass (scale toàn canvas + save/load + file cũ + kéo nhãn
  đúng chuột, điểm đứng yên, không đụng pan/selection); regression 9/9 e2e cũ + tikz +
  perf-check --assert pass; vitest 104; tsc/eslint/build sạch

### GĐ10 — Tô màu đa giác ✅
- Plan chi tiết: **`planGD10.md`**
- Hàng *Màu tô* + *Độ mờ tô* trong property panel cho đa giác; tô lúc đang 0% tự nâng 25%;
  multi-select tô đồng loạt; undo/redo từng lần; lưu cùng `.json`; TikZ export `\definecolor` +
  `fill=gdcN` theme-safe; golden `17-da-giac-to-mau` × 2 mode; e2e `e2e-fill.mjs`.
- **Tiến độ:** B0–B5 ✅ toàn bộ
- **Nghiệm thu:** đạt — e2e-fill pass; regression 10/10 e2e + tikz + perf --assert; vitest 113;
  tsc/eslint/build sạch; committed `5c502fa`.

### GĐ11 — Chỉnh sửa văn bản trên canvas (text tool nâng cấp) ✅
- Plan chi tiết: **`planGD11.md`** (5 quyết định chốt: overlay inline · popup gợi ý ·
  5 preset cỡ chữ · double-click sửa · op `content` + 9 ký hiệu THCS)
- `text-symbols.ts`: 5 preset T/S/N/L/XL + bảng 9 ký hiệu (° ∠ △ ∽ ⊥ ∥ ⌒ ≅ ⊙) +
  snippet trigger (tg→△, goc→∠, vg→⊥…).
- `text-editor.ts`: overlay absolute trên canvas — input + chip cỡ + bảng ký hiệu +
  popup gợi ý prefix-match; Enter/Esc/click-ngoài commit.
- `factory.ts`: `createText` nhận `fontSizePx`; `updateTextContent`; `FONT_SIZE_MAX` 36→72.
- `types.ts` + `history.ts`: op mới `{type:'content', uid, from, to}`; undo/redo nội dung.
- `main.ts` + `picker.ts`: double-click tool Chọn mở editor; `pickTextAt` hit-test.
- `property-panel.ts`: nút "Sửa nội dung…" + 5 chip cỡ thay stepper cũ.
- `tikz/names.ts` + `macro.ts` + `coordinate.ts`: `latexMathSymbols` map Unicode → LaTeX
  macro (`$^\circ$`, `$\angle$`, …) áp cho text node cả 2 mode.
- Golden `18-text-ky-hieu` × 2 mode; unit `text-symbols.test.ts` + `tikz-utils.test.ts`
  mở rộng; E2E `e2e-text.mjs`: tạo/sửa/undo/redo + snippet Tab + save/load + TikZ.
- **Tiến độ:** B0–B5 ✅ toàn bộ
- **Nghiệm thu:** đạt — e2e-text pass; regression 14/14 e2e + tikz + perf --assert;
  vitest 113+; tsc/eslint/build sạch; 23 file modified + 7 file mới.

### GĐ13 — Văn bản nhiều dòng + bỏ text khỏi TikZ ✅
- Plan chi tiết: **`planGD13.md`** (2 quyết định chốt: editor Enter=xuống dòng/
  Ctrl+Enter=chốt · bỏ hẳn văn bản tự do khỏi export TikZ cả 2 mode).
- `text-multiline.ts` (mới): render `\n` bằng tspan trong CÙNG MỘT JXG.Text —
  dy tương đối 1.25em + dx bù −width dòng trước (canvas measureText); n=1 giữ
  render mặc định ⇒ file cũ bất biến; sync tại 5 điểm mutation của factory.
- `text-editor.ts`: input → textarea auto-grow; payload `normalizeMultiline`
  (CRLF→LF, trim khối, giữ dòng trống giữa).
- TikZ: xóa nhánh `\node` text + `latexMathSymbols`; skip trước blockComment.
- Unit `text-multiline.test.ts`; exporter/io test cập nhật; golden 14+18 regen;
  E2E `e2e-text.mjs` thêm mục đa dòng + đảo assert TikZ.
- **Nghiệm thu:** đạt — vitest 139; 9/9 e2e + perf --assert; lint/build sạch.

### GĐ6 — Icon SVG kiểu GeoGebra + Zoom bằng scroll chuột ✅
- Plan chi tiết: **`planGD6.md`** (2 tính năng chốt với user: icon hình vẽ + scroll-zoom)
- **(1) Icon**: bộ SVG inline 24×24 tự vẽ kiểu GeoGebra cho đủ 19 tool + 19 elType
  (panel Đối tượng) — đầu vào xám / kết quả xanh, không phụ thuộc Font Awesome CDN
  cho phần vẽ; `.tool-btn.active` đổi nền tint + viền để icon đa màu vẫn rõ.
- **(2) Zoom**: lăn chuột = zoom TẠI CON TRỎ (chuột + Ctrl+wheel pinch trackpad),
  chặn trang cuộn theo; % zoom cập nhật qua `onZoomChanged`; tắt built-in legacy
  `zoom.wheel` của JSXGraph (trước đây phải Shift+scroll vì `needShift:true` mặc định).
- **Tiến độ:** B0–B5 ✅ toàn bộ
- **Nghiệm thu:** đạt — 19/19 icon riêng biệt không trùng; drift điểm-dưới-con-trỏ
  8.75e-3 (≈0.05% span); offline chặn CDN vẫn đủ icon; tsc/eslint/vitest 97/build sạch;
  7/7 e2e cũ + e2e-gd6 + perf-check --assert pass.

Ghi chú kỹ thuật GĐ6 (chi tiết + 3 bug thật trong `planGD6.md`):
- `setBoundingBox(bb, keep)` KHÔNG truyền mode = `"reset"` (zoomX=1); nhánh
  keepaspectratio pad khung về tâm khi aspect bb ≠ aspect pixel → điểm neo trôi.
  Giải pháp: dựng bb từ khung nhìn hiển thị (4 góc màn hình → world, luôn đúng tỉ lệ
  pixel) rồi `setBoundingBox(bb, true, 'update')`.
- JSXGraph default `zoom.needShift:true` + listener legacy `mousewheel`/`DOMMouseScroll`
  → scroll thường không zoom; tự viết handler chuẩn `wheel` (passive:false, preventDefault,
  chuẩn hóa deltaMode, clamp bước 0.85–1.35 chống giật trackpad inertia, trần 1e±4).
- Icon: palette thống nhất (input xám #94a3b8 / kết quả xanh #2563eb), helper
  dot/mark/seg/rightAngle; unit test khóa "không 2 tool dùng chung icon" — nguyên nhân cũ là
  glyph FA trùng (điểm=trung điểm, đường=song song, trung trực=vuông góc...).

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
| 2026-08-23 | **GĐ2 xong**: 8 phép dựng (`tools/construct/`) + factory methods + property panel (đổi tên/màu/nét/fill/ẩn) + hiển thị đo (độ dài/góc/dấu vuông/tick mark) + e2e-construct.mjs | Vá 2 bug thật phát hiện qua e2e: `getAttribute('name')` không đồng bộ sau rename (phải đọc `element.name`), và SmartPicker thiếu elType GĐ2 (`midpoint`/`perpendicular`/`parallel`/`bisector`/`tangent`/`tangentto`) khiến các đối tượng mới không click-chọn được. Bước tiếp: GĐ3 undo/redo + IO |
| 2026-08-23 | Chốt plan chi tiết GĐ3 (`planGD3.md`) | Replay-rebuild · save chỉ trạng thái · nút ở header |
| 2026-08-23 | **GĐ3-B1 xong**: `HistoryManager` (op list + cursor, squash create→remove, coalesce move) thay ConstructionLog; factory thêm `instantiate/clearAll/setLogging/notifyMoved`, record có `name`, bổ sung params glider/text/perpbisector/angle-measurement để replay trung dung; unit test history 11 case | tsc/eslint/vitest 30/30/build sạch; e2e smoke+construct regression pass. Bước tiếp: B2 wiring Ctrl+Z/Y + log move/rename/style |
| 2026-08-23 | **GĐ3-B2 xong**: drag-tracking (kéo điểm = 1 op move), Ctrl+Z/Y/Shift+Z + nút header enable/disable + status mô tả op, batch undo cho xóa cascade (`{type:'batch'}`), rename/style ghi op, e2e-history.mjs | Vá bug thật: shared mutable record giữa managed ↔ history op làm hỏng snapshot replay (fix: clone sâu khi push + instantiate làm việc trên bản sao); instantiate chưa áp lại params.style. vitest 33/33; smoke/construct/history e2e pass. Bước tiếp: B3 save/load json |
| 2026-08-23 | **GĐ3-B3 xong**: `io/project-io.ts` (serialize/parse-validate/tải file), `factory.restoreRecords`, nút Save/Open header + Ctrl+S/O, `__geoDraw.projectToJson/loadFromText`; e2e mở rộng: download event, filechooser thật + dialog confirm, deep-equal records, tệp hỏng an toàn | Lưu ý: parse tái dựng record theo trật tự key chuẩn để round-trip byte-stable. vitest 39/39; history/smoke/construct e2e pass. Bước tiếp: B4 context menu |
| 2026-08-23 | **GĐ3-B4 xong**: `ContextMenuUI` (clamp viewport, đóng Esc/click-ngoài), menu phần tử (Đổi tên/Nhân bản/Ẩn-Hiện/Xóa) + canvas (Chọn tất cả Ctrl+A/Fit/Xóa tất cả), hành động dùng chung shortcuts↔menu, e2e đủ kịch bản | Vá 2 bug: `.context-menu{display:flex}` đè `[hidden]`; batch lồng — chuyển sang đếm độ sâu, chỉ bracket ngoài cùng commit. Sửa thiết kế: sau load gieo baseline create-ops để undo đầu về đúng trạng thái đã mở. vitest 40/40; cả 3 e2e pass. Bước tiếp: B5 export PNG/SVG |
| 2026-08-23 | **GĐ3-B5 xong**: `io/image-export.ts` (SVG serialize + PNG raster ×2 nền trắng), nút Export SVG/PNG header; chuyển label/text sang `display:'internal'` để chữ nằm trong SVG; e2e: download SVG/PNG, kiểm label trong `<text>`, signature PNG | 2 phát hiện: label/text JSXGraph mặc định là overlay HTML (export svg mất chữ) → đổi mặc định render; foreignObject trong svg làm tainted canvas → strip khi serialize. vitest 40/40; cả 3 e2e pass. Còn B6 nghiệm thu tổng |
| 2026-08-23 | **GĐ3-B6 xong — GĐ3 hoàn tất**: `scripts/e2e-undo-matrix.mjs` (hình mẫu 31 đối tượng phủ 19/19 elType; undo từng bước −1 đều mỗi bước → rỗng + pool tên reset; redo deep-equal records; duplicate/kéo glider undo đúng); regression smoke+construct+history pass | Fix bug thật: JSXGraph không có elType `ray` → tạo `line` `straightFirst:false`. tsc/eslint/vitest 40/build sạch; cả 4 e2e pass. Bước tiếp: GĐ4 TikZ exporter v2 |
| 2026-08-23 | Chốt plan chi tiết GĐ4 (`planGD4.md`) | Phát hiện then chốt: TikZJax không bundle tkz-euclide → preview chỉ coordinate-mode; macro chỉ copy/download. MiKTeX local có sẵn cho spike B0 |
| 2026-08-23 | **GĐ4-B0 xong**: spike compile chốt bảng mappings — InterLL GetPoint (điểm duy nhất), InterLC First/Second theo index, tangent at/from, circum = First tâm/Second đỉnh#1, arc = helper tâm + towards-form; TikZJax CDN 1.5.2 biên dịch pure-TikZ OK qua Playwright | Đọc trực tiếp source tkz-euclide 5.13c cài local thay vì đoán; bỏ 3 macro đoán sai getter ở spike v1 |
| 2026-08-23 | **GĐ4-B1 xong**: exporter macro-mode HÀM THUẦN (records+resolver) đủ 19 elType — helper pool tránh trùng tên, altitude-foot→projection, tiếp tuyến index chọn nhánh, cung chọn thứ tự đi qua điểm giữa, nhãn heuristic 8 hướng, scale nhân thẳng tọa độ | Tách module nhỏ: context/macro-repr/macro/format; text lấy params.x/y (resolver chỉ cho điểm); polygon/angle chỉ fill khi style ghi rõ. vitest 62 |
| 2026-08-23 | **GĐ4-B2 xong**: coordinate-mode pure TikZ + golden-file 15 hình × 2 mode (30 .tex byte-stable, builder fixture tự tính tọa độ dẫn xuất) | **pdflatex compile sạch cả 15 macro ngay lần đầu**; tiếp điểm ngoài tự giải hình học (không phụ thuộc helper); arc CCW chứa điểm giữa. vitest 94 |
| 2026-08-23 | **GĐ4-B3 xong**: panel TikZ bên phải — mode/options tự cập nhật (debounce), Copy/Tải .tex, resolver live, `__geoDraw.exportTikZ` | Panel nghe cả input lẫn change (Playwright fill chỉ phát input). e2e-tikz pass + regression 4 e2e cũ pass |
| 2026-08-23 | **GĐ4-B4 xong**: preview TikZJax lazy CDN 1.5.2 — render `<script type=text/tikz>`, cache theo nguồn, nút Biên dịch luôn dùng output coordinate kèm note giải thích | e2e bấm Biên dịch nhận SVG THẬT qua mạng; offline rơi nhánh lỗi thân thiện. Bước tiếp: B5 nghiệm thu tổng |
| 2026-08-23 | **GĐ4-B5 xong — GĐ4 hoàn tất**: regression 5/5 e2e · tsc/eslint/vitest 94/build sạch · pdflatex 15/15 golden macro | Nghiệm thu PLAN.md đạt cả hai tiêu chí (compile sạch lần đầu + preview đúng hình). Bước tiếp: GĐ5 Polish/QA |
| 2026-08-23 | Chốt plan chi tiết GĐ5 (`planGD5.md`) | Touch gesture + a11y sâu HOÃN sang giai đoạn sau; mục tiêu pick p95 <5ms @150 obj, e2e assert trần nới 20ms |
| 2026-08-24 | **GĐ5-B0 xong**: `__geoDraw.pickAt/screenToWorld` + `scripts/perf-check.mjs` (fixture lưới ngang×dọc cắt nhau tham số `--objects`, đo pick/drag-rAF/load/undo) | Baseline @150 obj: pick p95 **0.6ms** — đã đạt mục tiêu <5ms ngay từ đầu; undo 232ms ≤500ms; load 268ms ≤1s. Số liệu trong `docs/perf-GD5.md` |
| 2026-08-24 | **GĐ5-B1 xong**: picker single-build + prefilter candidates (tol·1.5) trước pair-wise; rAF-coalesce pointermove (pointerdown giữ đồng bộ); ObjectList/PropertyPanel coalesced refresh theo rAF | Pick p95 0.6→0.2ms @150, 2.2→0.3ms @300; load/undo nhanh ~40%; hit distribution giống hệt baseline. Regression 5/5 e2e pass |
| 2026-08-24 | **GĐ5-B2 xong**: media queries ≤1024/≤768 (port prototype), sidebar overlay slide-in + nút toggle header + Esc/click-ngoài đóng, `100dvh`, touch target ≥40px, `scripts/e2e-responsive.mjs` | Vá 2 bug vỡ layout mobile phát hiện qua e2e: tràn ngang do `.header-center/right` thiếu min-width:0 và sidebar translateX tạo vùng cuộn (`overflow:hidden`). Desktop ≥1025px không đổi pixel nào; 5 e2e cũ pass |
| 2026-08-24 | **GĐ5-B3 xong**: footer/badge sửa "GĐ2"→"v2"; `docs/bugbash-GD5.md` checklist đầy đủ (tự động hóa phần chưa có e2e qua `e2e-bugbash.mjs`) | **Bug thật**: lỗi thân thiện (tiếp tuyến điểm-trong, 3 điểm thẳng hàng ×3 tool) bị `reset()` đè bằng hint ở 4 tool → setStatus chuyển xuống sau reset. Checklist PASS hết sau fix |
| 2026-08-24 | **GĐ5-B4 xong**: README.md (tiếng Việt) — tính năng, bắt đầu, e2e/perf commands, bảng phím tắt sinh từ registry.ts, kiến trúc, ghi chú TikZ/TikZJax GPL + môi trường kiểm chứng, roadmap hạng mục hoãn | — |
| 2026-08-24 | **GĐ5-B5 xong — GĐ5 HOÀN TẤT, xong toàn bộ PLAN**: 7/7 e2e + perf-check --assert @150/@300 · vitest 94 · tsc/eslint/build sạch · perf đạt §2.3 · bug-bash pass hết | Ứng dụng đạt trạng thái release v2.0.0; hạng mục hoãn ghi rõ ở planGD5.md §4 + README roadmap |
| 2026-08-24 | Chốt plan GĐ6 (`planGD6.md`) với user: SVG tự vẽ kiểu GeoGebra + scroll-zoom tại con trỏ + đồng bộ icon panel Đối tượng | Phát hiện then chốt: JSXGraph default `zoom.needShift:true` + listener legacy → scroll thường chưa từng zoom; `setBoundingBox` không mode = "reset" |
| 2026-08-24 | **GĐ6-B0→B2 xong**: `src/ui/icons/tool-icons.ts` 19 icon tool + 19 elType (palette xám-đầu-vào/xanh-kết-quả), toolbar + object-list dùng SVG, xóa TYPE_ICONS FA, CSS active tint; unit test khóa đủ-đủ/không-trùng | e2e-gd6 xác nhận 19/19 nút SVG, 0 FA, không icon trùng; offline chặn CDN vẫn đủ icon |
| 2026-08-24 | **GĐ6-B3 xong**: wheel-zoom tại con trỏ — handler chuẩn `wheel` (preventDefault, deltaMode, clamp bước, trần 1e±4), bb dựng từ khung nhìn hiển thị + `setBoundingBox(bb,true,'update')`, `onZoomChanged` cho % | 3 bug thật: setBoundingBox default mode "reset" (zoomX=1) + pad-về-tâm gây trôi neo; fy phải tính từ đỉnh (y thế giới hướng lên); screenToWorld nhận px tương đối — e2e truyền nhầm tuyệt đối |
| 2026-08-24 | **GĐ6-B4→B5 xong — GĐ6 HOÀN TẤT**: e2e-gd6 pass (drift 8.75e-3 ≈ 0.05% span, % cập nhật, trang không cuộn, Ctrl+wheel OK); regression 7/7 e2e cũ + perf-check --assert pass; vitest 97; tsc/eslint/build sạch; README + PLAN.md cập nhật | Trace `setBoundingBox` trong trang chứng minh bb cuối khớp từng chữ số — công cụ debug `__geoDraw.board/boardZoom/viewSpan` giữ lại cho tương lai |
| 2026-08-24 | **GĐ7-B0→B3 xong**: `board.ts` thêm panSession + beginPan/movePan/endPan/isPanning; `main.ts` wiring chuột giữa + kéo vùng trống + pointer capture + early-return khi panning; `factory.ts` `applyStylePatch` tách fontSize cho labeled point; `property-panel.ts` FONT_LIKE + appendFontSize (A−/A+); CSS panning cursor + font-size-value; status bar cập nhật text | 3 bug thật phát hiện/fix: `setAttribute` không nhận `label` (phải gọi `element.label.setAttribute`), fontSize điểm nằm ở label con, `pointerdown` return sớm khi `!activeTool` chặn pan giữa. Bước tiếp: B4 e2e-gd7 + B5 nghiệm thu |
| 2026-08-24 | Chốt plan GĐ8 (`planGD8.md`) với user: replace-first + confirm · T3 đoạn tiếp tuyến điểm tĩnh · dấu vuông ở chân cao · dropdown header tái dụng ContextMenuUI | Spike JSXGraph: angle mặc định `orthoType:'square'` — góc 90° tự vẽ ô vuông, không cần attr mới |
| 2026-08-24 | **GĐ8-B0→B2 xong**: `createAltitude` nhận opts ép tên chân; `createRightAngleMark` + replay; exporter macro `\tkzMarkRightAngle` (role hoặc deg≈90) + coordinate ô vuông; golden 16 phủ cả 2 nhánh | vitest 99/99 (2 golden mới tự ghi) |
| 2026-08-24 | **GĐ8-B3→B4 xong**: `insertTemplate` (confirm → cancel tool → batch remove-all + build → zoomFit), nút `#templatesBtn` + dropdown, `__geoDraw.insertTemplateById/templates`, `scripts/e2e-gd8.mjs` | 2 bug thật: 2 instance ContextMenuUI làm e2e-history strict-mode fail → tái dụng 1 instance; JSXGraph tự tên segment/angle (a,b,c/k_a) → assertion e2e chỉ so tên điểm |
| 2026-08-24 | **GĐ8-B5 xong — GĐ8 HOÀN TẤT**: e2e-gd8 pass (T1 17 · T2/T3 10 · undo 1 lần trả nguyên hình · OA=OB=3.0000); regression 8/8 e2e cũ + perf-check --assert; vitest 99; tsc/eslint/build sạch; README + PLAN.md cập nhật | GĐ7 vẫn còn B4–B5 (e2e-gd7 + nghiệm thu) — tiếp tục khi quay lại |
| 2026-08-24 | **GĐ8 bugfix theo test chi tiết của user**: (1) dấu vuông 270° tại D/E/H — `createRightAngleMark` tự hoán đổi cánh khi cross-product âm (sweep CCW về 90°, idempotent); (2) T1 B/C cùng đáy y=−2; (3) T2 zoom=200% — `GeoBoard.setZoom` + `TemplateDescriptor.zoom`; (4) T3 S=(8,0) + tiếp tuyến thành tia | Bug thật mới: filter `typeof X==='function'` khớp nhầm segment/angle (có method X trả NaN) nhiễm bbox zoom → lọc theo record.elType. e2e-gd8 mở rộng + 8/8 cũ + perf pass; screenshot 3 mẫu xác nhận ô vuông đúng |
| 2026-08-24 | **GĐ8 chỉnh round 2**: T1 A=(−1.3341,3.9554) + zoom 140% (B/C tính lại trên vòng qua A giữ tính nội tiếp); T3 zoom 100% + nối thêm OA, OB (12 obj) | e2e-gd8 assert mới (tọa độ A, \|OA\|=\|OB\|=\|OC\|, zoom từng mẫu, count 12) PASS; regression 8/8 cũ + perf + vitest 99 pass |
| 2026-08-24 | **GĐ7-B4→B5 xong — GĐ7 HOÀN TẤT** (chốt trong phiên GĐ9-B0): `e2e-gd7` pass sau khi sửa helper SVG font-size (JSXGraph đặt qua inline style, không phải attr — bug thật #5); regression smoke/construct/history/undo-matrix/responsive/bugbash/gd6/gd8 + tikz + perf-check --assert @150 pass | PLAN.md + planGD7.md cập nhật. Bắt đầu GĐ9: cỡ chữ tổng thể (hệ số nhân, persist file) + kéo nhãn điểm bằng chuột |
| 2026-08-24 | Chốt plan GĐ9 (`planGD9.md`) với user: chỉ canvas · hệ số nhân A−/A+ header · persist `fontScale` vào file · kéo tạm nhãn điểm · không vào undo history | Spike source JSXGraph: label default `fixed:true` trong options.label; `initMoveObject` yêu cầu isDraggable+!fixed; `setInteractivity` quét cả label con nên tool vẽ tự khóa nhãn |
| 2026-08-24 | **GĐ9-B1→B4 xong**: `factory.ts` BASE fonts + FONT_SCALE_PRESETS/MIN/MAX + `fontScale` field + `pointAttrs()` động + `setGlobalFontScale` (rewrite+bake style.fontSize) + `applyFontScaleDefault` + `readFontSize` public (property-panel delegate); `project-io` serialize/parse fontScale (omit-khi-1, clamp [0.5..3]); load order scale→restore→setInteractivity; header cụm A−/%/A+; `board.ts` ignoreLabels:false; POINT_ATTRS.label fixed:false; `picker.pickLabelAt` bbox DOM; pan-guard trong pointerdown | **Bug thật #1**: bật ignoreLabels thôi chưa kéo được nhãn — nhãn tạo sau khởi động vẫn fixed:true vì setInteractivity chỉ chạy khi đổi tool → fix POINT_ATTRS.label.fixed=false. Load file giờ đồng bộ setInteractivity theo tool hiện hành |
| 2026-08-24 | **GĐ9-B5 xong — GĐ9 HOÀN TẤT**: e2e-gd9 PASS (scale mọi chữ + chữ mới nhân scale + save/load + backward-compat file cũ + sàn 75% + kéo nhãn Δ≈(42,−30)px đúng chuột, điểm gốc đứng 1e-9, bb đứng, selection giữ, gap nhãn–điểm bất biến qua zoom); unit IO +5 (vitest 104); regression 10/10 e2e + tikz + perf-check --assert @150 (pick p95 0.30ms) | Bug thật #2: kỳ vọng e2e 13×1.5=20 sai — rescale từng bước 16×1.2=19.2→19 (drift ±1 do rounding tích lũy, chấp nhận). README cập nhật tính năng mới |
| 2026-08-25 | **GĐ10 xong** — Tô màu đa giác: property panel thêm Màu tô + Độ mờ; factory `applyFillStyle`; TikZ `\definecolor` + `fill=gdcN` theme-safe; undo op `set`; save/load `fillStyle`; golden 17 × 2 mode; e2e-fill.mjs; vitest 113; committed `5c502fa` | Chốt cùng ngày GĐ11 |
| 2026-08-25 | **GĐ11 xong** — Text tool nâng cấp: overlay inline editor (5 preset + symbol palette + snippet popup), double-click edit, op history `content`, `FONT_SIZE_MAX` 36→72, TikZ `latexMathSymbols`, golden 18-text-ky-hieu × 2 mode, e2e-text.mjs, unit text-symbols + tikz-utils mở rộng; 23 file modified + 7 file mới; vitest 113+; regression 14/14 e2e + tikz + perf --assert pass; README + PLAN.md cập nhật | Plan đầy đủ trong `planGD11.md` |

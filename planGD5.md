# PLAN GĐ5 — GeoDraw v2: Polish/QA

> **Trạng thái:** ✅ HOÀN TẤT (2026-08-24) — B0→B5 xong, nghiệm thu đạt.
>
> Phạm vi (theo `PLAN.md` §5): **performance (>150 obj)** · **responsive** · **bug-bash checklist** · **README**. Touch gesture và accessibility sâu **hoãn sang giai đoạn sau** (quyết định 2026-08-23).
>
> **Nghiệm thu tổng:** `pick()` < 5ms mỗi pointermove ở hình ≥150 đối tượng · layout dùng tốt ở 375px→desktop · checklist thao tác chính pass hết · README đầy đủ.

## 0. Quyết định thiết kế đã chốt

| Vấn đề | Quyết định |
|---|---|
| Touch gesture | **HOÃN** — JSXGraph đã bật pan 1 ngón + pinch-zoom (`board.ts:31-33`), đủ dùng cơ bản; long-press/double-tap/pointercancel dời sang giai đoạn sau |
| Accessibility sâu | **Để sau** — chỉ làm những gì B2 bắt buộc về mặt chức năng (nút toggle panel có title) |
| Mục tiêu perf | `pick()` **p95 < 5ms** mỗi move @ ≥150 obj; kéo điểm không giật; undo 1 bước @150 obj ≤ 500ms. E2e assert **trần nới lỏng** (p95 < 20ms) chống flake giữa các máy |
| Chiến lược tối ưu picker | **Prefilter ứng viên trước O(n²)** — giao điểm cách con trỏ > tol thì ít nhất 1 primitive của cặp cách con trỏ > tol ⇒ lọc `distPointToPrimitive ≤ tol·(1+ε)` trước, chỉ pair-wise các ứng viên. Tương đương về kết quả, giảm từ O(n²·intersect) xuống O(n·dist + k²) |
| Cache trong picker | Chỉ cache **trong phạm vi 1 lần pick** (gộp 2 lần gọi `curvePrimitives()` thành 1) + **coalesce pointermove theo rAF**. KHÔNG cache xuyên move (kéo điểm làm geometry đổi liên tục mà revision không nhảy — bẫy stale) |
| Batch re-render UI | Coalesce **trong UI component** (schedule rAF, nhiều notify → 1 render), KHÔNG đổi contract `onCreated/onRemoved` của factory — ít rủi ro nhất |
| Đo perf | Expose `__geoDraw.pickAt(x,y)` (trả target + ms) + script Playwright `perf-check.mjs`; baseline TRƯỚC tối ưu ghi vào `docs/perf-GD5.md` để so trước/sau |

## 1. Hiện trạng — ràng buộc từ code (GĐ4 vừa xong)

| Thực tế kiểm chứng | Hệ quả cho GĐ5 |
|---|---|
| `picker.pick()` chạy trên **mọi pointermove** (`main.ts:107-120`) và cả pointerdown | Hot path số 1; chuột polling cao (125–1000Hz) nhân hệ số lãng phí |
| Mỗi pick: `refreshLookupMaps()` dựng lại 2 Map (`picker.ts:166-173`) **và bị gọi 2 lần** (dòng 118 + 149); `curvePrimitives()` duyệt toàn bộ managed + chuyển primitive cũng **2 lần** (`nearestIntersection` xong rơi xuống `nearestCurve`) | Gộp 1 lần/pick là thắng nhanh, không đổi ngữ nghĩa |
| `nearestIntersection` quét **mọi cặp** primitive × mọi giao điểm O(n²) (`picker.ts:114-143`), bỏ qua cặp có chung cha | Với 150 obj (nhiều đoạn cắt nhau) mỗi move hàng nghìn phép intersect — chỗ tối ưu chính bằng prefilter |
| `ObjectListUI.refresh()` xoá `innerHTML` dựng lại toàn bộ; đăng ký `onCreated/onRemoved` (`object-list.ts:19-21`) mà `factory.remove()` phát **từng phần tử** trong cascade (`factory.ts:732`), `clearAll()` cũng vậy (`factory.ts:750`) | Load/undo/xóa-cascade N obj → N lần full re-render liên tiếp; coalesce rAF là đủ, khỏi thêm event mới |
| `PropertyPanelUI` re-render toàn panel trên mọi selection-change/created/removed | Cùng kiểu coalesce |
| `setInteractivity()` duyệt toàn bộ objectsList setAttribute `{fixed}` mỗi lần đổi tool (`factory.ts:920-929`) | Chỉ chạy khi bấm tool, không nằm hot path — chỉ diff nếu còn dư thời gian |
| `app.css`: **0 media query**, `--sidebar-width:280px`, `body{height:100vh}` (`app.css:17,28-35`); nút toolbar 36×34px (`app.css:129-131`) | Responsive trắng tinh; prototype cũ đã có sẵn 2 breakpoint + sidebar slide-in để port: `docs/prototype/css/styles.css:831-844` (≤1024px) và `:846-879` (≤768px) |
| Footer chữ stale **"JSXGraph engine · GĐ2"** (`index.html:143`); badge `v2-dev` | Sửa trong bug-bash |
| Font Awesome + TikZJax phụ thuộc CDN lúc runtime | Offline: icon mất nhưng app chạy — ghi README, không tự host ở GĐ5 |
| Không tồn tại README.md; 0 aria/focus-visible trong src | B4 viết từ đầu; a11y ghi "roadmap tương lai" |
| `__geoDraw` hiện { factory, history, selection, projectToJson, loadFromText, exportTikZ } | Bổ sung `pickAt()` cho perf script |
| Cả 5 e2e chỉ `chromium.launch()` desktop; không có benchmark nào | Thêm `e2e-responsive.mjs` + `perf-check.mjs`; không đụng e2e cũ |

## 2. Thiết kế lõi

### 2.1 Pipeline pick sau tối ưu (B1)

```
pointermove (native rate)
  → rAF-coalesce: chỉ giữ vị trí MỚI NHẤT, 1 pick/frame
      (pointerdown vẫn pick đồng bộ — không qua rAF, tránh lệch 1 frame lúc click)
SmartPicker.pick(pos):
  → 1 lượt duyệt managed: dựng managedMap/jxgObjects + primitives MỘT LẦN
  → nearestPoint: O(số điểm) như cũ
  → candidates = prims có distPointToPrimitive(pos) ≤ tol·1.5   ← lọc sớm
  → nearestIntersection: pair-wise CHỈ trên candidates (k² ≪ n²),
        shareParents kiểm tra như cũ
  → nearestCurve: dùng chung bảng primitives đã dựng
```

- Điều kiện đúng đắn của prefilter: giao điểm P ∈ prim_a ∩ prim_b với |P − pos| ≤ tol ⇒ dist(a,pos) ≤ tol và dist(b,pos) ≤ tol. Dùng ngưỡng tol·1.5 phòng sai số số học → **không có false negative**.
- Trường hợp n nhỏ (< ~30 candidates) hành vi và kết quả giống hệt bản cũ; golden/e2e hiện có là mạng lưới an toàn hồi quy.

### 2.2 Responsive layout (B2)

| Vùng màn hình | Hành vi |
|---|---|
| ≥ 1025px | Giữ nguyên hiện trạng (2 sidebar tĩnh 280px) — không đụng |
| ≤ 1024px | Sidebar 240px; nút toolbar/header thu gọn; touch target ≥ 40px |
| ≤ 768px | Header wrap 2 dòng; 2 sidebar thành **overlay slide-in** (nút toggle ở header, đóng khi click ngoài/Esc); canvas chiếm toàn bộ; `height:100dvh` (fallback `100vh`); status bar rút gọn; TikZ `<pre>` cuộn riêng |

- Port mẫu từ `docs/prototype/css/styles.css:831-879`, chỉnh lại class cho khớp DOM v2 (`aside.sidebar-left/right`, `.main-content`).
- Nút toggle: thêm 2 nút ở header (icon `fa-list`/`fa-code`), ẩn ở desktop; chỉ title, chưa đầu tư aria (a11y để sau).

### 2.3 Tiêu chí perf định lượng (đo trên máy dev, ghi `docs/perf-GD5.md`)

| Chỉ số @ fixture ≥150 obj | Baseline (B0) | Mục tiêu (sau B1) |
|---|---|---|
| `pick()` p95 mỗi move | đo | **< 5ms** (CI assert < 20ms) |
| Frame time khi kéo điểm (rAF delta trung bình) | đo | không giật cảm quan, p95 < 32ms |
| Load file .json 150 obj | đo | ≤ 1s |
| Undo 1 bước (replay toàn bộ) | đo | ≤ 500ms |

## 3. Các bước triển khai

### B0 — Baseline perf + fixture ✅
**File:** `scripts/perf-check.mjs` (mới), sửa `src/main.ts` (expose `__geoDraw.pickAt`), `docs/perf-GD5.md` (mới — ghi số liệu).

- [ ] Fixture sinh **≥150 đối tượng** qua `__geoDraw.factory` (chạy trong page): lưới ~15 đoạn ngang × 10 đoạn dọc cắt nhau (nhiều giao điểm tiềm năng) + điểm + circle + đa giác + vài phép dựng — tham số hóa `--objects`
- [ ] `__geoDraw.pickAt(x,y)` trả `{ target tóm tắt, ms }`; script quét lưới vị trí → thống kê p50/p95/max
- [ ] Đo thêm: kéo điểm 3 giây (rAF delta), save/load, undo 1 bước
- [ ] Ghi bảng baseline vào `docs/perf-GD5.md`

**Kết quả mong đợi:** có số liệu thật xác nhận điểm nóng (kỳ vọng pick p95 đã > 5ms ở 150 obj — nếu không, thu hẹp phạm vi B1).

### B1 — Tối ưu performance ✅
**File:** sửa `src/tools/picker.ts`, `src/main.ts` (rAF coalesce), `src/ui/object-list.ts`, `src/ui/property-panel.ts`, tùy chọn `src/engine/factory.ts` (setInteractivity diff).

- [ ] Picker: gộp build maps+primitives 1 lần/pick; prefilter candidates trước pair-wise (§2.1); bỏ double `refreshLookupMaps`
- [ ] `main.ts`: coalesce pointermove theo rAF (giữ vị trí mới nhất); pointerdown giữ pick đồng bộ
- [ ] ObjectList/PropertyPanel: schedule refresh theo rAF — N notify liền nhau → đúng 1 render; đảm bảo trạng thái cuối cùng luôn khớp (render đọc state hiện tại, không queue từng thay đổi)
- [ ] Chạy lại `perf-check.mjs` → cập nhật bảng trước/sau trong `docs/perf-GD5.md`, đạt mục tiêu §2.3
- [ ] Regression: 5/5 e2e cũ pass (hành vi smart-pick không đổi)

**Kết quả mong đợi:** pick p95 < 5ms @150 obj; tsc/eslint/vitest/build sạch.

### B2 — Responsive CSS ✅
**File:** sửa `src/styles/app.css`, `index.html` (2 nút toggle sidebar), `scripts/e2e-responsive.mjs` (mới).

- [ ] Media queries theo §2.2 — desktop ≥1025px không đổi pixel nào
- [ ] Overlay sidebar ≤768px: toggle mở/đóng, click ngoài/Esc đóng, canvas vẫn thao tác được khi đóng
- [ ] `100dvh`, status bar rút gọn, touch target ≥40px ở breakpoint nhỏ
- [ ] `e2e-responsive.mjs`: viewport 375×667 — sidebar ẩn ban đầu, toggle mở/đóng; 1280×800 — layout tĩnh như cũ; vẽ 1 hình đơn giản ở viewport nhỏ vẫn pass
- [ ] Regression 5/5 e2e cũ (desktop) pass

### B3 — Bug-bash desktop + checklist ✅
**File:** `docs/bugbash-GD5.md` (mới — checklist + kết quả chạy tay), sửa lỗi phát hiện thấy.

- [ ] Sửa footer stale "GĐ2"; rà badge/version hiển thị
- [ ] Checklist chạy tay (ghi kết quả từng mục vào `docs/bugbash-GD5.md`):
  - Tạo đủ 19 elType; 8 phép dựng cả nhánh suy biến (tiếp tuyến điểm trong → lỗi thân thiện)
  - Undo/redo mọi loại op; xóa cascade; duplicate; rename trùng tên
  - Save/load round-trip; mở file hỏng không mất hình; export SVG/PNG đúng chữ
  - Panel TikZ: mode/options/copy/download/Biên dịch preview; xóa hết → placeholder
  - Context menu mọi mục; phím tắt bảng đầy đủ; Esc/Enter đúng lúc đang tool nhiều bước
  - Edge: resize cửa sổ giữa chừng, zoom cực đại/cực tiểu rồi Fit, hình rỗng, hình 150 obj
- [ ] Buffer fix bug tìm được (ghi nhật ký từng con)

### B4 — README.md ✅
**File:** `README.md` (mới, tiếng Việt).

- [ ] Giới thiệu + tính năng (vẽ/dựng/đo, undo, save/load, export ảnh, TikZ 2 chế độ, preview)
- [ ] Bắt đầu: yêu cầu (Node, MiKTeX tùy chọn cho compile kiểm chứng), npm i / dev / build / test / lint / chạy e2e (`BASE_URL`)
- [ ] Bảng phím tắt (sinh từ `registry.ts` cho đỡ lệch)
- [ ] Kiến trúc tóm tắt (engine/tools/tikz/io/ui — dẫn chiếu PLAN.md)
- [ ] Ghi chú TikZ: macro-mode đã kiểm chứng pdflatex + tkz-euclide 5.13c; preview chỉ coordinate-mode vì TikZJax không bundle tkz-euclide; TikZJax GPL-3.0 nên lazy-load CDN không bundle
- [ ] Roadmap: touch gesture, accessibility (hạng mục hoãn của GĐ5)

### B5 — Nghiệm thu tổng + PLAN.md ✅

- [ ] Toàn bộ e2e: 5 cũ + e2e-responsive + perf-check pass; vitest/tsc/eslint/build sạch
- [ ] Bảng perf trước/sau đạt mục tiêu §2.3; bug-bash checklist **pass hết** (tiêu chí nghiệm thu PLAN.md)
- [ ] Cập nhật `PLAN.md`: tick GĐ5 + nhật ký tiến độ

**KẾT QUẢ mong đợi:** GĐ5 HOÀN TẤT.

## 4. Phạm vi HOÃN — ghi rõ để không thất thoát (giai đoạn sau)

| Hạng mục | Nội dung dời |
|---|---|
| Touch gesture | long-press mở context menu · `pointercancel` cho luồng tool · double-tap đóng đa giác/góc · wording status bar theo thiết bị · e2e Playwright device-emulation (hasTouch) · tham khảo `docs/prototype/js/main.js:904-925` |
| Accessibility | aria-label nút icon-only · focus-visible cho `.btn/.tool-btn` · role="menu"/arrow-key cho context menu · live-region cho status bar · row object-list focusable |
| Khác (nếu còn thời gian) | Font Awesome self-host hoặc fallback text · `window.confirm` → modal riêng · object-list ảo hóa khi >500 obj |

## 5. File thay đổi dự kiến

| Loại | File |
|---|---|
| Mới | `planGD5.md`, `docs/perf-GD5.md`, `docs/bugbash-GD5.md`, `README.md`, `scripts/perf-check.mjs`, `scripts/e2e-responsive.mjs` |
| Sửa | `src/tools/picker.ts` (prefilter + single-build), `src/main.ts` (rAF coalesce + `__geoDraw.pickAt`), `src/ui/object-list.ts`, `src/ui/property-panel.ts` (coalesced refresh), `src/engine/factory.ts` (setInteractivity diff — tùy chọn), `src/styles/app.css` (media queries + overlay), `index.html` (nút toggle sidebar + footer text), `PLAN.md` (nhật ký) |

## 6. Rủi ro & biện pháp

| Rủi ro | Biện pháp |
|---|---|
| rAF-coalesce làm preview lệch 1 frame / mất move cuối | Pointerdown giữ pick đồng bộ; trước `onDoubleClick`/tool-state chuyển không phụ thuộc move trung gian; nếu lệch cảm quan thì hạ mức: chỉ throttle khi tool ≠ pointer |
| Prefilter làm mất giao điểm hợp lệ | Chứng minh điều kiện cần (§2.1) + hệ số an toàn 1.5; regression 5 e2e + smoke kéo-hình bắt ngay |
| Cache stale khi kéo điểm (geometry đổi, revision đứng yên) | Không cache vượt ranh giới 1 pick — chỉ gộp 2 lượt build nội bộ; nâng cấp lên revision-cache chỉ khi B0 chứng minh còn thiếu |
| Media query làm vỡ layout desktop | Desktop ≥1025px không đụng selector cũ, chỉ thêm rule trong `@media`; e2e desktop regression + soi 1280×800 |
| Ngưỡng perf flake giữa các máy/CI | Số liệu nghiệm thu ghi theo máy dev; assert trong script đặt trần rộng (20ms) chỉ để bắt suy thoái lớn |
| README trôi nổi theo thời gian | Ghi rõ môi trường đã kiểm chứng (tkz-euclide 5.13c / MiKTeX 26.2 / Node hiện dùng) và ngày chốt |

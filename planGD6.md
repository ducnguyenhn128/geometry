# PLAN GĐ6 — GeoDraw v2: Icon SVG kiểu GeoGebra + Zoom bằng scroll chuột

> **Trạng thái:** ✅ HOÀN TẤT (2026-08-24) — B0→B5 xong, nghiệm thu đạt.
>
> Phạm vi (2 tính năng chốt với user): **(1) sửa bộ icon hình vẽ** — đẹp/rõ như
> GeoGebra, thay glyph Font Awesome trùng lặp; **(2) zoom bằng lăn chuột** —
> scroll thường zoom tại con trỏ (trước đây phải Shift+scroll do mặc định
> `zoom.needShift:true` của JSXGraph).
>
> **Nghiệm thu:** 19/19 tool có icon SVG riêng không trùng · panel Đối tượng dùng
> cùng bộ icon · lăn chuột zoom tại con trỏ (chuột + Ctrl+wheel pinch trackpad),
> % cập nhật, trang không cuộn · offline (chặn CDN) vẫn đủ icon · vitest 97 ·
> tsc/eslint/build sạch · 7/7 e2e cũ + e2e-gd6 + perf-check --assert pass.

## 0. Quyết định thiết kế đã chốt (bấm chọn với user)

| Vấn đề | Quyết định |
|---|---|
| Cách làm icon | **SVG inline tự vẽ kiểu GeoGebra** (thay vì đổi glyph FA) — mô tả đúng phép dựng, không phụ thuộc CDN |
| Hành vi zoom | **Scroll thường = zoom tại con trỏ**; Ctrl+scroll (pinch trackpad) cũng zoom; chặn trang cuộn theo |
| Phạm vi icon | Đồng bộ luôn sang **panel Danh sách đối tượng** (cột icon theo elType) |

## 1. Hiện trạng — ràng buộc từ code (đã kiểm chứng)

| Thực tế | Hệ quả |
|---|---|
| `toolbar.ts` render `<i class="fas …">`; registry có icon **trùng/sai nghĩa**: điểm=trung điểm, đường thẳng=song song, trung trực=vuông góc, cung=`fa-archway`, tiếp tuyến=`fa-hand-point-right` | Nguyên nhân "icon xấu, không rõ" — glyph tổng quát không diễn tả được phép dựng |
| JSXGraph default `zoom.needShift:true` + listener chỉ bind event legacy `mousewheel`/`DOMMouseScroll` | Scroll thường KHÔNG zoom — phải tự viết handler chuẩn `wheel` |
| `zoomIn(x,y)/zoomOut(x,y)` dùng `attr.zoom.factorx/factory` đọc lúc gọi, **không nhận factor truyền vào** | Không thể truyền factor tùy chỉnh → phải tự dựng bounding box |
| **`setBoundingBox(bb, true)` không truyền mode → mặc định `"reset"` (zoomX=1)**; nhánh keepaspectratio **pad khung về tâm** khi aspect bb ≠ aspect pixel | Zoom-tại-điểm qua setBoundingBox phải truyền mode `'update'` VÀ bb phải đúng tỉ lệ pixel sẵn, nếu không điểm neo trôi |
| `getUsrCoordsOfMouse` dùng `getCoordsTopLeftCorner` có **cache 1 giây** theo thời gian | Đo đạc trong test phải cùng một "frame transform" mới so sánh được |
| `__geoDraw.screenToWorld` nhận px **tương đối trong #jxgbox** (cộng rect.left/top) | E2e phải truyền tọa độ tương đối — bug đo đạc đầu tiên của B4 |
| E2e cũ chọn tool qua `[title*=…]` | Đổi `innerHTML` nút không vỡ test cũ |

## 2. Thiết kế lõi

### 2.1 Hệ icon SVG (B0–B2)

- Module `src/ui/icons/tool-icons.ts`: `TOOL_ICONS` (19 tool) + `ELTYPE_ICONS`
  (19 elType, thêm `measurement`/`tickmark` không có tool) + `ICON_FALLBACK`.
- **Ngôn ngữ hình thống nhất**: đầu vào = nét xám `#94a3b8` + chấm rỗng tâm trắng;
  kết quả = nét xanh `#2563eb` đậm hơn; stroke 1.8–2.2, đầu nét tròn, grid 24×24.
  Mỗi icon là "mini-phép-dựng": vd trung trực = đoạn AB + nét vuông góc + dấu ⊥;
  tiếp tuyến = vòng tròn + điểm ngoài + tiếp tuyến chạm vòng.
- `toolbar.ts` render `toolIconSvg(id)` (fallback giữ an toàn); `object-list.ts`
  render `elTypeIconSvg(elType)`; bỏ `TYPE_ICONS` (FA) khỏi `engine/types.ts`.
- CSS: `.tool-btn svg` 22px; `.tool-btn.active` đổi từ **nền xanh đặc** sang
  **nền tint + viền xanh** để icon đa màu vẫn rõ khi đang chọn.

### 2.2 Wheel-zoom tại con trỏ (B3)

```
wheel (chuẩn, passive:false, luôn preventDefault)
  → chuẩn hóa deltaY (deltaMode 1=dòng ×33, 2=trang ×400)
  → factor = clamp(exp(-deltaY·0.002), 0.85, 1.35)   // 1 notch ≈ ×1.2, chống giật trackpad
  → chặn trần [1e-4, 1e4] theo zoomX
  → đọc KHUNG NHÌN HIỂN THỊ thực (4 góc màn hình → world, luôn đúng tỉ lệ pixel)
  → scale đều quanh con trỏ: fx,fy = vị trí con trỏ trong khung (fy TỪ ĐỈNH — y thế giới hướng lên)
  → setBoundingBox(bb mới, keepaspectratio:true, 'update')   // 'update' để zoomX nhân đúng
```

- Tắt built-in: `zoom:{wheel:false}` — built-in chỉ nghe event legacy và cần Shift.
- Nút ±/Fit giữ hành vi JSXGraph (zoom tâm); mọi đường zoom phát `onZoomChanged`
  → `main.ts` cập nhật `#zoomLevel` (bỏ passive wheel-listener đoán mò cũ).
- `destroy()` gỡ listener; expose thêm `__geoDraw.board/boardZoom/viewSpan` cho e2e.

## 3. Các bước triển khai — kết quả

### B0 — Khung module + test ràng buộc ✅
`src/ui/icons/tool-icons.ts` (mới) · `tests/tool-icons.test.ts` (mới)
- [x] Helper `dot/mark/seg/rightAngle` + palette chốt; test: đủ 19 tool id, không
      2 icon giống nhau (nguyên nhân cũ), elType nào cũng có icon + fallback.

### B1 — 11 icon nhóm Vẽ + wire toolbar ✅
- [x] pointer, điểm, đoạn, đường, tia, đường tròn tâm-điểm, đường tròn 3 điểm,
      cung 3 điểm, đa giác, góc, văn bản; toolbar + CSS active tint.

### B2 — 8 icon nhóm Dựng + panel Đối tượng ✅
- [x] giao, trung điểm (+dấu bằng nửa đoạn), trung trực (+dấu ⊥), vuông góc,
      đường cao, song song, phân giác, tiếp tuyến; `object-list.ts` dùng SVG;
      xóa `TYPE_ICONS` FA.

### B3 — Wheel-zoom tại con trỏ ✅
- [x] Thiết kế §2.2; `board.ts` + `main.ts`.

### B4 — E2E GĐ6 + regression ✅
`scripts/e2e-gd6.mjs` (mới)
- [x] 19/19 nút chứa SVG, 0 glyph FA còn lại, không icon trùng; object-row SVG.
- [x] Lăn lên/×1.27, % cập nhật 100→127%, trang không cuộn; lăn xuống thu nhỏ;
      Ctrl+wheel zoom; bất biến điểm-dưới-con-trỏ **drift 8.75e-3 ≈ 0.05% span**;
      nút Fit/± cập nhật %; vẽ được sau nhiều lần zoom.
- [x] Offline chặn CDN: 19/19 icon SVG vẫn hiển thị.
- [x] Regression 7/7 e2e cũ + `perf-check --assert` (pick p95 0.2ms @150) pass.

### B5 — Nghiệm thu tổng + tài liệu ✅
- [x] vitest **97/97** · tsc · eslint · build sạch; 8/8 e2e + perf pass.
- [x] `planGD6.md` (file này) · `PLAN.md` (GĐ6 + nhật ký) · `README.md`.

## 4. Bug thật bắt được trong GĐ6 (ghi nhớ kỹ thuật)

1. **`setBoundingBox` không mode = `"reset"`** → `zoomX=1` (mất % zoom); nhánh
   keepaspectratio pad khung **về tâm** khi aspect lệch → điểm neo trôi. Phải truyền
   `'update'` + dựng bb từ khung nhìn hiển thị (đúng tỉ lệ pixel sẵn).
2. **Hướng fy**: y thế giới hướng lên — tỉ lệ con trỏ phải tính **từ đỉnh** khung;
   tính từ đáy gây drift dương đúng bằng `(1−2·fy)·newH` (bắt qua e2e).
3. **`screenToWorld` nhận tọa độ tương đối** — e2e truyền nhầm tuyệt đối khiến drift
   đo được là artifact của transform, không phải của thuật toán (phát hiện nhờ trace
   `setBoundingBox` trong trang: bb cuối khớp từng chữ số, drift thật 0.05%).

## 5. File thay đổi

| Loại | File |
|---|---|
| Mới | `src/ui/icons/tool-icons.ts`, `tests/tool-icons.test.ts`, `scripts/e2e-gd6.mjs`, `planGD6.md`, `docs/gd6-toolbar.png`, `docs/e2e-gd6.png` |
| Sửa | `src/ui/toolbar.ts`, `src/ui/object-list.ts`, `src/engine/types.ts` (bỏ TYPE_ICONS), `src/engine/board.ts` (wheel zoom + onZoomChanged + destroy dọn listener), `src/main.ts` (zoom display qua callback, expose board/boardZoom/viewSpan), `src/styles/app.css` (svg sizing + active tint + .object-icon), `README.md`, `PLAN.md` |

## 6. Rủi ro & biện pháp (đánh giá sau khi làm)

| Rủi ro | Kết quả |
|---|---|
| Icon vẽ tay lệch phong cách | Palette + helper dùng chung từ đầu → 19 icon đồng nhất; soi ảnh `docs/gd6-toolbar.png` |
| setBoundingBox phá điểm neo | Xem §4.1–4.2 — giải pháp bb-from-visible-window + mode 'update' |
| Test đo drift sai do cache transform 1s của JSXGraph | Xem §4.3 — hover trước khi đo + so sánh trong cùng frame |
| Trackpad inertia zoom quá nhanh | Clamp bước 0.85–1.35/event + trần zoom 1e±4 |
| Mất icon khi offline | SVG inline — kiểm chứng bằng route-block CDN: 19/19 |

# PLAN GĐ7 — Pan bằng kéo chuột + Điều chỉnh cỡ chữ

> **Trạng thái:** ✅ Hoàn tất — pan + font size per-object hoạt động đúng; e2e-gd7 pass,
> regression toàn bộ + perf-check --assert đạt (chốt trong phiên GĐ9-B0).
>
> **Phạm vi (2 tính năng chốt):** **(1) Pan bằng kéo chuột** — kéo vùng trống ở tool Chọn + chuột giữa mọi tool; **(2) Điều chỉnh cỡ chữ** — nút A−/A+ trong property panel cho điểm/text/đoạn hiển thị.

---

## 0. Quyết định thiết kế đã chốt

| Vấn đề | Quyết định |
|---|---|
| Cách pan | **Kéo vùng trống** ở tool Chọn (không Shift) + **chuột giữa** ở mọi tool; pointer capture để kéo ra ngoài canvas vẫn hoạt động |
| Thuật toán pan | Dựng bb từ khung nhìn hiện + `setBoundingBox(bb, true, 'update')` — dịch thuần, giữ % zoom, không drift (cùng cơ chế zoomAtCursor) |
| Cỡ chữ điểm | Áp `fontSize` lên **element nhãn con** (`element.label.setAttribute`), không phải visProp của điểm (JSXGraph `setAttribute` không nhận case `label`) |
| Phạm vi đổi cỡ chữ | Điểm, text, measurement — giới hạn [8, 36] |
| Phản hồi UI | Cursor `grabbing` khi pan; cập nhật tọa độ real-time trong status bar |

---

## 1. Hiện trạng — ràng buộc từ code

| Thực tế | Hệ quả |
|---|---|
| `board.ts` đã có `zoomAtCursor` dùng `setBoundingBox(bb, true, 'update')` | Có thể tái dụng pattern cho pan — đã có trong commit |
| `main.ts` `pointerdown` chỉ xử lý `button === 0` và chỉ khi có activeTool | Chuột giữa bị bỏ qua; kéo vùng trống không có pan |
| `factory.ts` `setAttribute(style)` gọi trực tiếp `element.setAttribute` | FontSize cho điểm có nhãn bị mất offset + không redraw (vì JSXGraph không nhận `label` trong visProp) |
| Property panel hiện có color/stroke-width/fill/visibility | Chưa có điều chỉnh cỡ chữ |
| `pointermove` luôn qua `picker.pick` + tool preview | Khi pan cần bỏ qua pick/tool để preview không nhảy |

---

## 2. Thiết kế lõi

### 2.1 Pan engine (`board.ts`)

```
panSession = { lastClientX, lastClientY }   // undefined = không pan

beginPan(e)   → lưu vị trí con trỏ hiện tại
movePan(e)    → dxPx, dyPx → dxWorld, dyWorld
                bb = getBoundingBox()
                sx = (bb[2]-bb[0]) / rect.width
                sy = (bb[1]-bb[3]) / rect.height
                dxWorld = -dxPx * sx   // kéo phải → nội dung trôi phải → bb dịch trái
                dyWorld =  dyPx * sy   // y thế giới hướng lên
                setBoundingBox([bb[0]+dxWorld, bb[1]+dyWorld, bb[2]+dxWorld, bb[3]+dyWorld], true, 'update')
endPan()      → xoá panSession
isPanning     → getter
```

- Không cần clamp zoom: pan thuần dịch, width/height bb giữ nguyên → hệ số update = 1.

### 2.2 Canvas event wiring (`main.ts`)

```
mousedown: nếu button===1 → preventDefault (chặn autoscroll chuột giữa)
pointerdown:
  - nếu button===1 → beginCanvasPan (mọi tool)
  - nếu button===0 + activeTool==='pointer' + hitEmpty + !shift → onPress (bỏ chọn) rồi beginCanvasPan
  - nếu button===0 + activeTool khác → xử lý tool bình thường
pointermove:
  - nếu isPanning → movePan + cập nhật coordDisplay; return sớm (không pick/tool)
pointerup/pointercancel (window):
  - endCanvasPan
```

- Dùng `setPointerCapture` để tiếp tục nhận event khi con trỏ ra ngoài canvas.
- Khi đang pan, `pendingMoveEvent` không được xử lý → preview tool không nhảy.

### 2.3 Style patch cho điểm có nhãn (`factory.ts`)

```
applyStylePatch(element, style):
  nếu là POINT_LIKE + có fontSize trong style:
    label?.setAttribute({fontSize})
    xóa fontSize khỏi patch
  element.setAttribute(patch)
```

Áp dụng ở 2 nơi: `setStyle()` và `createByType()` (khi restore/rebuild).

### 2.4 UI điều chỉnh cỡ chữ (`property-panel.ts` + `app.css`)

- `FONT_LIKE = [...POINT_LIKE, 'text', 'measurement']`, `FONT_MIN=8`, `FONT_MAX=36`
- `readFontSize(el)`: điểm → `el.label.getAttribute('fontSize')`; text/measurement → `el.getAttribute('fontSize')`
- `appendFontSize(els)`: nút A−, hiển thị giá trị, nút A+; step ±1, clamp [8,36]
- CSS: `.font-size-value` (min-width 30px, center, font-weight 600)
- CSS: `.jxgbox.panning, .jxgbox.panning * { cursor: grabbing !important; }`

---

## 3. Các bước triển khai

### B0 — Pan infrastructure trong GeoBoard ✅
`src/engine/board.ts`
- [x] Thêm `panSession` field + `beginPan/movePan/endPan/isPanning`
- [x] `movePan`: đọc bb + rect, tính sx/sy, dịch bb, `setBoundingBox(..., true, 'update')`

### B1 — Canvas event wiring ✅
`src/main.ts`
- [x] `mousedown` chặn autoscroll button===1
- [x] `beginCanvasPan`/`endCanvasPan` với pointer capture
- [x] `pointerdown` phân nhánh: middle→pan, left+select+hitEmpty→pan, còn lại→tool
- [x] `pointermove`: nếu `isPanning` → `movePan` + update coord; return sớm
- [x] Window `pointerup`/`pointercancel` gọi `endCanvasPan`

### B2 — Style patch + điều chỉnh cỡ chữ ✅
`src/engine/factory.ts`
- [x] `applyStylePatch`: tách fontSize cho labeled point
- [x] Áp ở `setStyle()` và `createByType()`

`src/ui/property-panel.ts`
- [x] `FONT_LIKE`, `FONT_MIN/MAX`
- [x] `readFontSize` (điểm qua label, text/measurement trực tiếp)
- [x] `appendFontSize`: A−/A+ + value display
- [x] Gọi `appendFontSize` trong single + multi selection

### B3 — CSS + status bar ✅
`src/styles/app.css`
- [x] `.font-size-value`
- [x] `.jxgbox.panning * { cursor: grabbing !important; }`

`index.html`
- [x] Cập nhật status text: *"kéo vùng trống hoặc chuột giữa để di chuyển, lăn chuột để thu phóng"*

### B4 — E2E GĐ7 ✅
`scripts/e2e-gd7.mjs` (mới)
- [x] Pan chuột giữa ở tool Vẽ điểm: kéo → khung nhìn dịch, coord đổi, cursor grabbing
- [x] Pan kéo vùng trống ở tool Chọn: bấm vùng trống → bỏ chọn + mở pan; nhả không kéo → không đổi
- [x] Pan ra ngoài canvas (pointer capture): kéo ra khỏi rồi quay vẫn dịch được
- [x] Điểm trôi khi pan: đặt điểm cố định, pan, đối chiếu tọa độ → drift ≈ 0 (kéo trên điểm Δbb = 0 tuyệt đối)
- [x] Font size: chọn 1 điểm → A−/A+ đổi cỡ chữ nhãn; chọn text → đổi cỡ; chọn measurement → đổi cỡ; clamp 8/36
- [x] Multi-select font qua min(...) + apply đồng loạt (appendFontSize dùng chung cho single/multi)
- [x] Regression: 8/8 e2e cũ pass (pan không vỡ pick/tool khi không panning)

### B5 — Nghiệm thu tổng ✅
- [x] `vitest` — 99/99 pass (chạy lại trong GĐ9-B0)
- [x] `tsc` · `eslint` · `vite build` sạch
- [x] Cập nhật `PLAN.md` + `planGD7.md`
- [x] Regression smoke/construct/history/undo-matrix/responsive/bugbash/gd6/gd8 + `e2e-gd7`
      + `e2e-tikz` + `perf-check --assert` @150 (pick p95 0.20ms) PASS hết

---

## 4. Bug thật bắt được trong GĐ7

1. **`setAttribute` không nhận `label`** — JSXGraph chỉ thay `visProp.label` nguyên object, mất offset và không redraw. Giải pháp: gọi `element.label.setAttribute({fontSize})` trước, rồi `setAttribute` phần còn lại cho element chính.
2. **FontSize của điểm nằm ở label con** — `el.getAttribute('fontSize')` trả `undefined` cho điểm; property panel phải đọc từ `el.label.getAttribute('fontSize')`.
3. **Pan không bắt khi activeTool falsy** — `pointerdown` cũ return sớm nếu `!activeTool`, nên pan giữa luôn không hoạt động. Fix: kiểm tra button trước.
4. **Pointer capture có thể fail nếu pointer đã nhả** — bọc `setPointerCapture` trong try/catch; `pointerup`/`pointercancel` trên `window` vẫn bắt được phiên.
5. **(phát hiện khi chạy e2e-gd7 lần đầu, GĐ9-B0)** — JSXGraph internal text đặt font-size qua **inline style** (`style="...font-size: 13px"`) chứ KHÔNG phải attribute `font-size` trên `<text>`; helper e2e đọc `getAttribute('font-size')` luôn ra null. Fix test: đọc `getComputedStyle(node).fontSize` (dạng `"15px"`). App không có lỗi.

---

## 5. File thay đổi

| Loại | File |
|---|---|
| Sửa | `src/engine/board.ts` (panSession + beginPan/movePan/endPan), `src/main.ts` (pan events), `src/engine/factory.ts` (applyStylePatch), `src/ui/property-panel.ts` (FONT_LIKE + appendFontSize), `src/styles/app.css` (panning cursor + font-size-value), `index.html` (status text) |
| Mới | `planGD7.md` (file này), `scripts/e2e-gd7.mjs` |

---

## 6. Rủi ro & biện pháp

| Rủi ro | Biện pháp |
|---|---|
| Pan drift do aspect ratio | Dùng `setBoundingBox(bb, true, 'update')` + bb dựng từ khung nhìn hiển thị (đúng tỉ lệ pixel) — đã chốt ở GĐ6 |
| Pan vỡ pick/tool | `pointermove` return sớm khi `isPanning`; `pendingMoveEvent` không xử lý |
| Font size không đồng bố | `readFontSize` có fallback (13 cho điểm, 14 cho text/measurement) |
| Multi-select font size lệch | Lấy `Math.min(...)` của các cỡ chữ hiện tại làm giá trị hiển thị; apply đồng loạt |

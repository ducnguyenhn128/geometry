# PLAN GĐ9 — Cỡ chữ tổng thể (hệ số nhân) + Kéo nhãn điểm bằng chuột

> **Trạng thái:** ✅ Hoàn tất — e2e-gd9 pass; regression 9/9 e2e cũ + tikz + perf-check
> --assert pass; vitest 104; tsc/eslint/build sạch.
>
> **Phạm vi (2 tính năng chốt với user):** **(1) Cỡ chữ tổng thể** — hệ số nhân áp lên
> mọi chữ trên canvas (nhãn điểm / text / measurement), persist vào file dự án;
> **(2) Kéo nhãn điểm bằng chuột** — vị trí nhãn A/B/C… kéo tạm trong session.

---

## 0. Quyết định thiết kế đã chốt

| Vấn đề | Quyết định |
|---|---|
| Phạm vi font | **Chỉ canvas**: nhãn điểm, text tự do, measurement. UI shell giữ nguyên |
| Cơ chế | **Hệ số nhân** — cụm A−/[100%]/A+ ở header; scale áp lên chữ hiện có + làm default cho chữ mới |
| Persist font | **Lưu file dự án** — trường optional `fontScale` trong ProjectFile (omit khi = 1, backward-compatible) |
| Undo font | **Không ghi history op** — setting dự án như bật/tắt lưới, zoom % |
| Kéo nhãn | **Chỉ nhãn điểm** — native JSXGraph (`ignoreLabels: false`) |
| Persist nhãn | **Không** — `relativeCoords` của JSXGraph giữ trong session; undo/load/reset về offset `[8,8]` |

## 1. Hiện trạng — ràng buộc từ code

| Thực tế | Hệ quả |
|---|---|
| Font cứng: điểm 13 (`factory.ts` POINT_ATTRS), measurement 13 (MEASUREMENT_ATTRS), text 14 (createText) | Phải động hóa theo scale |
| JSXGraph `setAttribute` không nhận case `label` (GĐ7 bug #1) | Ghi fontSize điểm luôn qua `element.label.setAttribute`; internal text đặt font-size qua inline style (GĐ7 bug #5) |
| Replay/instantiate áp `record.params.style` | Đổi scale phải **bake** kết quả vào `style.fontSize` từng record, nếu không undo/reload reset về 13/14 |
| Label mặc định `fixed:true` nhưng `setInteractivity` đã set fixed cho MỌI object gồm label → ở tool Chọn label đang `fixed:false` sẵn | Bật `ignoreLabels:false` + guard pan là đủ; tool vẽ vẫn khóa label (fixed:true theo interactivity) |
| SmartPicker không thấy label | Nhãn = "vùng trống" với pan GĐ7 (`hitEmpty`) → cần `pickLabelAt(clientX,clientY)` dựa bbox DOM `<text>` |
| drag-tracking chỉ bắt khi pick trúng điểm/text | Bấm vào nhãn không sinh op move giả — an toàn |
| `parseProjectFile` nghiêm ngặt + round-trip byte-stable | `fontScale` optional, validate clamp [0.5..3], serialize đúng thứ tự key |

## 2. Thiết kế lõi

### 2.1 Font scale engine (`factory.ts`)

```
fontScale = 1.0                    // field factory
FONT_SCALE_PRESETS = [75, 100, 125, 150, 200]% · FONT_SCALE_MIN=0.5 · MAX=3

setGlobalFontScale(scale):         // hành động UI
  clamped = clamp(scale, MIN, MAX)
  ratio = clamped / fontScale
  với mỗi managed el:
    point-like có nhãn: cur = label.getAttribute('fontSize') ?? 13
    text/measurement : cur = el.getAttribute('fontSize') ?? 14/13
    next = clamp(round(cur × ratio), 8, 36)
    áp attribute (điểm → element.label.setAttribute)
    bake: record.params.style.fontSize = next   // chống reset replay/load
  fontScale = clamped             // default cho CHỮ MỚI
applyFontScaleDefault(scale):      // nội bộ load-file: chỉ set field,
                                   // KHÔNG rewrite (records sắp được dựng lại)
default tạo mới: point-label = measurement = round(13·s); text = round(14·s)
readFontSize(el): helper đọc effective size — property panel tái dụng
```

### 2.2 Persist (`types.ts`, `project-io.ts`, `main.ts`)

- `ProjectFile.fontScale?: number`.
- Serialize thứ tự key: app, version, savedAt, `fontScale?`, records — omit khi = 1
  (file cũ không đổi byte nào). Parse: số hợp lệ → clamp [0.5..3]; sai/thiếu → undefined (=1).
- Load: `applyFontScaleDefault(project.fontScale ?? 1)` TRƯỚC `restoreRecords` —
  record thiếu style.fontSize vẫn đúng cỡ nhờ default nhân scale.

### 2.3 Header UI (`index.html`, `main.ts`, `app.css`)

- Cụm `A− [100%] A+` trong header-right (trước nhóm grid/axes/snap); A−/A+ dịch bước
  trong FONT_SCALE_PRESETS; hiển thị % hiện tại; setStatus feedback.

### 2.4 Kéo nhãn điểm (`board.ts`, `picker.ts`, `main.ts`)

```
board init:        ignoreLabels: false
SmartPicker.pickLabelAt(evt): quét nhãn của point/glider/intersection/midpoint,
                   hit-test getBoundingClientRect() node SVG <text> (+pad 3px)
main.ts pan-guard: nhánh pointer+hitEmpty+!shift — nếu pickLabelAt(e) != null
                   → return sớm (không pan, KHÔNG deselect), JSXGraph tự kéo nhãn
```

- Vị trí sau kéo = `relativeCoords.scrCoords` của JSXGraph — sống qua update/zoom/pan
  trong session; mất khi rebuild (undo/load) → đúng thiết kế "kéo tạm".
- Tool khác pointer: label bị `setInteractivity(false)` fix cứng → bấm qua nhãn vẫn
  vẽ bình thường.

## 3. Các bước triển khai

### B0 — Chốt tồn đọng GĐ7 (B4–B5) ✅
- [x] Chạy `e2e-gd7.mjs`: PASS sau khi sửa helper SVG font-size (bug thật #5 planGD7 —
      đọc `getComputedStyle` thay vì attribute)
- [x] Regression smoke/construct/history/undo-matrix/responsive/bugbash/gd6/gd8
      + tikz + perf-check --assert @150 (pick p95 0.20ms) PASS
- [x] Cập nhật `PLAN.md` + `planGD7.md`

### B1 — Engine fontScale ✅
- [x] `factory.ts`: hằng BASE font + presets/min/max export; field `fontScale`
      + getter; `pointAttrs` động (label.fontSize = round(13·s)); measurement/text
      tạo mới nhân scale; `setGlobalFontScale` (rewrite + bake); `applyFontScaleDefault`;
      `readFontSize` public; property-panel chuyển sang tái dụng

### B2 — Persist file ✅
- [x] `types.ts` ProjectFile.fontScale?
- [x] `project-io.ts`: serialize (omit-khi-1, đúng thứ tự key) + parse validate clamp
- [x] `main.ts`: saveProject truyền scale; loadFromText applyFontScaleDefault TRƯỚC restore
      (+ đồng bộ setInteractivity sau load); `__geoDraw.fontScale()` debug API

### B3 — Header UI ✅
- [x] `index.html`: cụm A−/%/A+; `app.css`: `.font-scale-group/.font-scale-value`
- [x] `main.ts`: `fontScaleHandlers()` — step preset + display + status

### B4 — Kéo nhãn điểm ✅
- [x] `board.ts`: `ignoreLabels: false`
- [x] `factory.ts`: POINT_ATTRS.label `fixed: false` (mấu chốt — xem bug thật #1)
- [x] `picker.ts`: `pickLabelAt`
- [x] `main.ts`: pan-guard nhánh hitEmpty

### B5 — Test + nghiệm thu ✅
- [x] Unit: project-io round-trip có/không fontScale + clamp biên 0.5/3 + file cũ
      (11 test IO, tổng vitest **104**)
- [x] `scripts/e2e-gd9.mjs`: PASS — scale áp mọi chữ kể cả chữ tạo sau; % display;
      không push history op; save/load giữ scale + chữ mới sau load đúng default;
      file cũ thiếu fontScale mở được (scale=1, chữ bake giữ nguyên); A− tới sàn 75%;
      kéo nhãn Δ≈(42,−30)px đúng theo chuột, ĐIỂM GỐC đứng tuyệt đối, bb không dịch,
      selection không mất; gap nhãn–điểm bất biến qua zoom; pan vùng trống vẫn OK
- [x] Regression toàn bộ 10 e2e + tikz + perf-check --assert @150 (pick p95 0.30ms)
- [x] Cập nhật `PLAN.md` + file này + README

## 4. Bug thật bắt được trong GĐ9

1. **Nhãn không kéo nổi dù đã bật `ignoreLabels:false`** — JSXGraph mặc định cho nhãn
   `fixed: true` (options.label), và `setInteractivity` chỉ chạy khi ĐỔI TOOL nên nhãn của
   điểm tạo sau đó vẫn khóa. Fix: `POINT_ATTRS.label.fixed = false`; tool vẽ vẫn khóa nhãn
   nhờ vòng lặp setInteractivity quét cả label con.
2. **e2e kỳ vọng sai cỡ chữ sau 2 bước preset** — rescale nhân TỈ LỆ từng bước
   (13 → ×1.25 = 16 → ×1.2 = 19.2 → 19) chứ không phải thẳng 13×1.5 = 19.5 → 20:
   drift ±1 px do rounding tích lũy, chấp nhận theo thiết kế (đã ghi ở §4 rủi ro).

## 4. Rủi ro & biên giới

| Rủi ro | Biện pháp |
|---|---|
| Số chữ trục (ticks) không scale nổi post-hoc | Ngoại phạm v1 — ghi rõ limitation (chữ hình học là chính) |
| Rounding tích lũy ±1px qua nhiều lần ×ratio | Chấp nhận — cùng cấp sai số GeoGebra |
| Bake làm record/save thêm key fontSize | Chấp nhận — nhất quán replay > dung lượng |
| Ctrl+Z không hoàn được đổi scale | By design (giống lưới/zoom) |
| Context menu/dblclick trên nhãn vẫn coi là canvas | Chấp nhận v1 — pick không thấy label |
| TikZ export bỏ qua offset/fontScale nhãn | Ngoài phạm vi — heuristic 8 hướng giữ nguyên |

## 5. File thay đổi

| Loại | File |
|---|---|
| Sửa | `src/engine/factory.ts`, `src/engine/board.ts`, `src/engine/types.ts`, `src/io/project-io.ts`, `src/tools/picker.ts`, `src/ui/property-panel.ts`, `src/main.ts`, `index.html`, `src/styles/app.css`, `plan/PLAN.md`, `README.md` |
| Mới | `plan/planGD9.md` (file này), `scripts/e2e-gd9.mjs` |

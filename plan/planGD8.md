# PLAN GĐ8 — Mẫu hình có sẵn (Templates)

> **Trạng thái:** ✅ Hoàn tất (2026-08-24).
>
> **Phạm vi:** Bộ mẫu hình dựng sẵn dùng nhiều (tam giác nội tiếp + đường cao, tam giác
> vuông + đường cao, đường tròn + tiếp tuyến) — bấm nút là có ngay hình chuẩn để chỉnh sửa
> hoặc xuất TikZ. Chèn qua factory nên được **undo/redo/save/export miễn phí**.

---

## 0. Quyết định thiết kế đã chốt (với user)

| Vấn đề | Quyết định |
|---|---|
| Chèn khi board đang có hình | Confirm "sẽ thay thế" → xóa cũ + chèn mẫu trong **1 batch** → Ctrl+Z trả nguyên hình cũ |
| Tiếp tuyến T3 | Vẽ **đoạn** SA/SB; điểm tiếp xúc tính chính xác tọa độ nằm TRÊN vòng (điểm tĩnh — kéo S không theo, chấp nhận) |
| Dấu hiệu phụ | T1: dấu vuông tại D/E/F · T2: tại A và H (element `angle` + export `\tkzMarkRightAngle`); T3 không dấu theo spec gốc |
| UI | Nút header dropdown, tái dụng `ContextMenuUI` (GĐ3) |

## 1. Hiện trạng — ràng buộc từ code

| Thực tế | Hệ quả |
|---|---|
| Mọi tạo/xóa đi qua `factory.ts` ghi history op | Template build qua factory được undo/redo/save/export TikZ miễn phí |
| `createAltitude(vertex, side)` chưa nhận `opts` (nhưng `buildAltitudeFoot/Segment` nội bộ đã hỗ trợ) | Cần passthrough opts để ép tên chân D/E/F |
| `prepareName()` bỏ qua kết quả `takeSpecific` thất bại | Tên trùng bị nuật lặng → bắt buộc **replace-first** (pool tên reset sạch trước khi chèn) |
| `loadFromText` dùng `history.replaceAll` | Không undo được → KHÔNG dùng đường này cho insert |
| Exporter xuất mọi angle → `\tkzMarkAngle` (`macro.ts`) | Cần nhánh 90°/role='right-angle' → `\tkzMarkRightAngle` + ô vuông ở coordinate-mode |
| `ContextMenuUI.open(x, y, items)` generic | Tái dụng cho dropdown header, không viết component mới |

## 2. Thiết kế lõi

### 2.1 Template registry (`src/templates/index.ts`)

```ts
interface TemplateDescriptor {
  id: string;
  label: string;                    // hiện trên menu
  build(f: GeometryFactory): void;  // gọi thuần factory API, ép tên bằng { name }
}
export const TEMPLATES: TemplateDescriptor[] = [ /* 3 mẫu */ ];
```

Thứ tự tạo: cha đứng trước con (giống file .json), parentIds tự lo qua factory.

### 2.2 Tọa độ 3 mẫu (đã kiểm chứng hình học)

- **T1 — tam giác nhọn nội tiếp (O) + 3 đường cao AD, BE, CF:**
  O=(0,0), R=4; A/B/C trên vòng ở 95°/230°/335° → cung 135°/105°/120° → góc
  ≈67.5°/52.5°/60° toàn nhọn, scalene. Circle dạng tâm–điểm `(O,A)` → macro
  `\tkzDrawCircle(O,A)` đúng ký hiệu SGK. 3 cạnh = segment AB/BC/CA; đường cao
  `createAltitude` ép tên chân D (từ A), E (từ B), F (từ C); dấu vuông
  (A,D,C), (B,E,A), (C,F,A).
- **T2 — tam giác vuông tại A, đường cao AH (∠B > ∠C):**
  B=(0,0), C=(6,0), A=(2, 2√2) — AB·AC = −8+8 = 0 chính xác; AB=√12 < AC=√24
  → tanB > 1 → ∠B > ∠C ✓. H=(2,0) qua `createAltitude(A, BC)`; dấu vuông tại
  A: (B,A,C) và tại H: (A,H,C).
- **T3 — (O,R), S ngoài, 2 tiếp tuyến SA/SB, nối OS và AB:**
  O=(0,0), R=(0,−3) (điểm bán kính trên vòng), S=(5.5,0); tiếp xúc
  x=R²/d=9/5.5≈1.636, y=±√(9−x²)≈±2.514 → A trên, B dưới; đoạn SA, SB, OS, AB.

Số đối tượng: T1 = 4 điểm + circle + 3 cạnh + 3 chân + 3 đoạn cao + 3 dấu = **17**;
T2 = 4 + 3 cạnh + AH + 2 dấu = **10**; T3 = 5 + circle + 4 đoạn = **10**.

### 2.3 Right-angle mark (không thêm elType mới)

- `factory.createRightAngleMark(armStart, vertex, armEnd, opts?)` → wrap `createAngle`
  với attrs riêng: `type:'sectorsquare'` (JSXGraph vẽ ô vuông khi góc 90°), radius nhỏ,
  fill nhẹ; record giữ `elType:'angle'`, thêm `params.role:'right-angle'`.
  → Không đụng GEO_ELEMENT_TYPES/picker/project-io/object-list.
- Spike nhỏ trong B0 xác nhận JSXGraph render 'sectorsquare' đúng; fallback: sector nhỏ
  trên canvas, export vẫn `\tkzMarkRightAngle` đúng.
- `tikz/macro.ts`: case 'angle' — nếu `params.role==='right-angle'` hoặc deg≈90±tol →
  `\tkzMarkRightAngle[size=.5](s,v,e)`; ngược lại giữ nguyên.
- `tikz/coordinate.ts`: nhánh tương tự → vẽ ô vuông nhỏ (4 cạnh) thay sector fill.

### 2.4 Insert flow (`main.ts`)

```
insertTemplate(t):
  nếu board có đối tượng && !confirm('Chèn mẫu sẽ thay thế hình hiện tại. Tiếp tục?') → return
  activeTool?.cancel(); selection.clear()
  history.beginBatch()
    removeAllManaged()        // pattern removeAllObjects hiện có (không confirm)
    t.build(factory)
  history.endBatch()          // 1 đơn vị undo duy nhất
  board.zoomFit(); setStatus(`Đã chèn mẫu "${t.label}"`)
```

Undo 1 lần → trả nguyên trạng thái trước chèn; redo replay chuẩn create/remove.

### 2.5 UI dropdown header

- `index.html`: nút `#templatesBtn` (icon `fa-shapes`, title "Chèn hình mẫu") ở header-right.
- `main.ts`: click → `ContextMenuUI` instance riêng `.open(rect.left, rect.bottom+4, items)`
  liệt kê `TEMPLATES`; item action → `insertTemplate`.
- Expose `__geoDraw.insertTemplate(id)` + `__geoDraw.templates()` cho e2e/debug.

## 3. Các bước triển khai

### B0 — Factory nâng cấp nhỏ ✅
`src/engine/factory.ts`
- [x] `createAltitude(vertex, side, opts?: CreateOpts)` passthrough vào foot/segment
- [x] `createRightAngleMark(s, v, e, opts?)` — spike chốt: JSXGraph mặc định
  `orthoType:'square'` + `orthoSensitivity:1` → góc ≈90° TỰ vẽ ô vuông, không cần
  attr lạ; chỉ cần radius cố định 0.4 + `params.role='right-angle'` cho exporter
- [x] Nhánh replay `buildByType` case 'angle' với role='right-angle'

### B1 — Template registry ✅
`src/templates/index.ts` (mới)
- [x] `TemplateDescriptor` + `TEMPLATES` 3 builder theo §2.2

### B2 — Right-angle export + golden ✅
`src/tikz/macro.ts`, `src/tikz/coordinate.ts`
- [x] Nhánh right-angle 2 mode: role HOẶC deg≈90 (tol 1°, khớp canvas) →
  `\tkzMarkRightAngle[size=.5]` / ô vuông 4 điểm; ngược lại giữ sector cũ
`tests/tikz/fixtures.ts` + `tests/tikz/golden/16-dau-vuong.{macro,coord}.tex`
- [x] Golden 16 phủ CẢ HAI nhánh: role tại A + auto (params rỗng, góc thực 90°) tại H

### B3 — Insert flow + UI header ✅
`src/main.ts`, `index.html`
- [x] `insertTemplate` + confirm + batch + zoomFit + status
- [x] Nút `#templatesBtn` (fa-shapes) + dropdown — **tái dụng instance `contextMenu`
  duy nhất** (2 instance song song làm e2e-history strict-mode fail — bug thật GĐ8)
- [x] `__geoDraw.insertTemplateById` + `__geoDraw.templates`
- [x] Tách helper `removeEverything()` dùng chung "Xóa tất cả" ↔ chèn mẫu

### B4 — E2E GĐ8 ✅
`scripts/e2e-gd8.mjs`
- [x] Menu mở đủ 3 mục, Esc đóng
- [x] T1 board rỗng: 17 obj, tên điểm {A,B,C,D,E,F,O}, TikZ `\tkzDrawCircle` + 3 `\tkzMarkRightAngle`
- [x] T2 khi có T1: confirm → 10 obj; **undo 1 lần → đúng T1 (17 obj, đủ tên)**; redo → T2
- [x] T3: 10 obj, OA=OB=3.0000 (dung sai 1e-6), OS=5.5; TikZ `\tkzDrawCircle(O,…)`
- [x] Cancel confirm (dismiss dialog) → không đổi gì
- [x] Lưu ý assertion: chỉ so tên ĐIỂM — segment/angle có tên tự sinh JSXGraph
  (a,b,c…/k_a) từ trước, không phải lỗi template

### B5 — Nghiệm thu tổng ✅
- [x] `vitest` 99/99 (thêm golden 16 ×2) · `tsc` · `eslint` · `vite build` sạch
- [x] Regression: smoke/construct/history/undo-matrix/tikz/responsive/bugbash/gd6 (8/8) + `e2e-gd8` + `perf-check --assert` (pick p95 0.2ms @150)
- [x] README + PLAN.md cập nhật

## 4. Bug thật bắt được trong GĐ8

1. **2 instance `ContextMenuUI` song song** — tạo instance riêng cho dropdown mẫu hình
   làm `e2e-history` fail strict-mode (`locator('.context-menu')` resolved to 2 elements).
   Fix: tái dụng đúng 1 instance `contextMenu` cho cả canvas menu lẫn dropdown header.
2. **JSXGraph tự đặt tên cho segment/angle** (`a,b,c…`, `k_a`) — assertion e2e so TOÀN BỘ
   `record.name` bị thừa tên; phải lọc `POINT_LIKE` elTypes. Đây là hành vi có từ trước
   (không phải template gây ra), chỉ lộ ra khi đếm tên.

## 4b. Bugfix sau test chi tiết của user (2026-08-24)

| Bug | Nguyên nhân gốc | Fix |
|---|---|---|
| Dấu vuông tại D/E (T1) và H (T2) vẽ thành sector **270°** (pac-man); F và A đúng | JSXGraph angle vẽ sector **CCW từ cánh 1 → cánh 2**; thứ tự cánh cho sweep CCW = 270° → `trueAngle`=270, không rơi vào ngưỡng ortho (|270−90| > 2°) → sector. Khớp đúng hiện tượng: mark có cross-product dương thì đúng, âm thì hỏng | `createRightAngleMark` đo `(armStart−v)×(armEnd−v)`: âm → **hoán đổi 2 cánh** trước khi tạo. Idempotent với replay; parentIds lưu thứ tự đã swap nên exporter tự đúng, golden 16 không đổi |
| T1 muốn B, C cùng đáy | — | B=(−√12,−2), C=(√12,−2) (vẫn trên vòng R=4); kiểm chứng 3 góc nhọn + chân cao trong cạnh |
| T2 cần **zoom = 200%** sau chèn | — | `GeoBoard.setZoom(factor, center?)` (scale bb quanh tâm, mode 'update' — không drift); `TemplateDescriptor.zoom?`; `insertTemplate` có zoom → canh tâm theo bbox ĐIỂM + setZoom, không → zoomFit |
| **Bug thật mới khi làm setZoom**: zoomX thành NaN | Filter `typeof element.X === 'function'` khớp nhầm MỌI element (segment/angle trong bundle cũng có method `X`, gọi không đối số trả NaN) → `Math.min(NaN…)` nhiễm bbox → `setBoundingBox([NaN…])` | Lọc theo `record.elType ∈ POINT_LIKE` thay vì typeof X |
| T3: S quá gần vòng; tiếp tuyến cần là **tia** | — | S=(8,0) (OS=8); `createSegment(S,A/B)` → `createRay(S,A/B)` (tia từ S qua tiếp điểm); OS, AB giữ segment; count vẫn 10 |

Nghiệm thu bugfix: e2e-gd8 mở rộng (yB=yC=−2 · zoom T2=200%±0.01 · OS=8 · đếm 2 ray) PASS ·
screenshot 3 mẫu xác nhận dấu vuông là ô vuông · vitest 99 · tsc/eslint/build sạch ·
8/8 e2e cũ + perf-check --assert pass.

## 4c. Chỉnh round 2 theo user (2026-08-24)

| Yêu cầu | Triển khai |
|---|---|
| T1: A=(−1.3341, 3.9554) + zoom 140% | A đặt đúng tọa độ chốt → R = \|OA\| ≈ 4.1745 (A không còn trên vòng R=4 cũ) → **B/C tính lại trên vòng** x=±√(R²−4)≈±3.664, giữ y=−2 để tam giác vẫn NỘI TIẾP (đã kiểm chứng 3 góc nhọn); `zoom: 1.4`. e2e assert A đúng tọa độ + \|OA\|=\|OB\|=\|OC\| + zoom 140% |
| T3: zoom 100% + nối thêm OA, OB | `zoom: 1`; thêm 2 segment OA, OB (bán kính tới tiếp điểm) → count 10→**12**. e2e assert count + zoom 100% |

Lưu ý thiết kế: giữ cấu trúc circle = tâm–điểm `(O,A)` để macro xuất `\tkzDrawCircle(O,A)`
đúng ký hiệu; vì A đổi nên bán kính đổi theo, B/C phải bám vòng mới giữ tính nội tiếp.

Nghiệm thu round 2: e2e-gd8 PASS · vitest 99 · tsc/eslint/build sạch · 8/8 e2e cũ + perf-check pass ·
screenshot T1 (A mới, 140%, ô vuông D/E/F) + T3 (100%, OA/OB, 12 obj) xác nhận.

## 5. Rủi ro & biện pháp

| Rủi ro | Biện pháp |
|---|---|
| Kéo B/C rời vòng tròn; kéo S không theo tiếp điểm | Chấp nhận: mẫu = điểm khởi đầu tĩnh, hành vi drag nhất quán với mọi đối tượng khác |
| JSXGraph 'sectorsquare' render lạ | Spike B0; fallback sector nhỏ — export vẫn RightAngle đúng |
| Undo batch lớn (remove all + ~17 creates) hơi chậm | Rebuild đã đo <500ms @31 obj (GĐ3) → vô hại |
| Xung đột GĐ7 dang dở (B4–B5) | GD08 không đụng `board.ts`/pointer-flow; khuyến nghị hoàn tất GĐ7 trước |

## 6. File thay đổi

| Loại | File |
|---|---|
| Sửa | `src/engine/factory.ts`, `src/tikz/macro.ts`, `src/tikz/coordinate.ts`, `index.html`, `src/main.ts`, `tests/tikz/fixtures.ts`, `README.md`, `PLAN.md` |
| Mới | `planGD8.md`, `src/templates/index.ts`, `scripts/e2e-gd8.mjs`, `tests/tikz/golden/16-*.tex` ×2 |

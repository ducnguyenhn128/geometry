# PLAN GĐ4 — GeoDraw v2: TikZ exporter v2 + Preview

> **Trạng thái:** 🔨 Đang triển khai — theo thứ tự B0→B5.
>
> Phạm vi (theo `PLAN.md` §5): mappings 2 chế độ **macro/coordinate**; panel mã TikZ; golden-file tests (~15 hình mẫu); preview TikZJax.
>
> **Nghiệm thu tổng:** mã macro paste Overleaf/pdflatex compile sạch lần đầu; preview coordinate-mode đúng hình trong app.

## 0. Quyết định thiết kế đã chốt

| Vấn đề | Quyết định |
|---|---|
| Preview trong app | TikZJax (@rod2ik) **không bundle tkz-euclide** (chỉ tkz-tab/physics/circuitikz/chemfig/yquant/tikz-feynhand/pgf-spectra/kinematikz + core TikZ) → nút Biên dịch luôn render output **coordinate-mode** (pure TikZ), kèm ghi chú UI; macro mode chỉ Copy/Tải `.tex` |
| Vị trí UI | **Panel phải** thay placeholder "Mã TikZ" sẵn có (index.html đã chừa từ GĐ0) |
| Kiến trúc exporter | **Hàm thuần** `exportTikZ(records[], resolver, options)`; `resolver(uid)→{x,y}`: app đọc live JXG element (`X()`/`Y()`), golden tests cấp fixture tĩnh ⇒ test không cần DOM/board |
| Tham chiếu hình học (macro) | Đi theo **tên điểm cha** (walk parentIds — chỉ point-family có tên); helper point sinh ra (hướng phân giác, tiếp điểm, tâm ngoại tiếp…) lấy từ pool tên phụ `gdH1…` kiểm tra against usedNames |
| Golden tests | Vitest thuần; fixture JSON (records + tọa độ tĩnh) + file vàng `.tex`; mỗi hình × 2 chế độ = ~30 file; so khớp byte-stable sau canonicalize newline |
| Compile kiểm chứng | MiKTeX 26.2 local (`pdflatex`) — không phụ thuộc mạng cho B0 |

## 1. Hiện trạng — ràng buộc từ code (GĐ3 vừa xong)

| Thực tế kiểm chứng | Hệ quả cho GĐ4 |
|---|---|
| Record đủ dữ liệu: `uid/elType(19)/jxgType/parentIds/params/name` | Exporter KHÔNG cần đụng engine — chạy trên records thuần |
| `params.role:'altitude-foot'` (intersection[vertex,side]) / `'altitude'` (segment vertex–foot) | Map chân đường cao sang `\tkzDefPointBy[projection=onto X--Y]` thay vì InterLL; segment altitude vẽ thường |
| `params.index` của intersection / tangentto | Chọn nhánh kết quả (InterLC 1/2, tangent-from T1/T2) |
| `params.kind:'length'/'angle'` + `armUids`, `params.count` (tickmark) | Mapping đo/tick riêng khỏi text thường |
| `ray` = jxgType `'line'` + elType `'ray'` (fix GĐ3-B6) | Mapping tia riêng: `[add=0 and 1]` |
| Chỉ point-family có name (point/glider/intersection/midpoint); curve vô danh | Mọi lệnh vẽ phải diễn đạt đối tượng qua cặp/bộ ba TÊN ĐIỂM cha (đệ quy parentIds) |
| Tangent 2 trường hợp: jxgType `tangent` (điểm trên vòng) / `tangentto` (ngoài, index 0/1) | Macro khác nhau: `[tangent at=P](O)` vs `[tangent from=P](O,A)` |
| Circle 2 kiểu: jxgType `circle` (tâm–điểm) / `circumcircle` (3 điểm) | `\tkzDrawCircle(O,A)` vs `\tkzDefCircle[circum]` |
| Style sống trong `params.style`: strokeColor/strokeWidth/dash/fillColor/fillOpacity/visible | visible:false → vẫn emit def nếu bị tham chiếu, bỏ lệnh draw; hex → xcolor |
| Sidebar phải có placeholder "Mã TikZ (GĐ4)"; `__geoDraw` hiện { factory/history/selection/projectToJson/loadFromText } | Panel UI thay nội dung placeholder; expose thêm `exportTikZ` |
| Label JSXGraph tự anchor, không lưu vị trí tương đối | Heuristic 8 hướng theo vector trọng-tâm-hình→điểm; option labels on/off |
| MiKTeX 26.2 (pdflatex) có trên máy | Spike B0 compile local, nhanh và offline-safe |

## 2. Thiết kế lõi

### 2.1 Pipeline xuất

```
exportTikZ(records, resolver, options)
  → buildContext(records)
      uid→record map; usedNames (tên point hiện có);
      helperPool: gdH1, gdH2… (bỏ qua tên đã dùng);
      latexName(uid): tên điểm hoặc lỗi nếu chưa được định nghĩa
  → phase DEF  (macro mode): duyệt records theo thứ tự (cha trước con bất biến),
      mỗi record phát 0..n dòng \tkzDef*/\tkzInter* + alias
  → phase DRAW: dòng \tkzDraw*/\tkzMark*/\tkzLabel* (macro) hoặc
      \coordinate + \draw/\fill/\node (coordinate) — tôn trọng visible/style
  → phase WRAP: options.standalone ? documentclass standalone + usepackage
      : chỉ \begin{tikzpicture}; definecolor cho màu hex; comments % nếu bật
  → trả string '\n'-joined
```

- Coordinate mode KHÔNG dùng tkz macro: mọi hình học tính số ngay trong exporter (tâm bán kính cung/tròn ngoại tiếp từ resolver — tái dùng `src/geometry/math.ts`).
- Số format chuẩn hóa 1 nơi: `fmtNumber(n)` (làm tròn 4 chữ số thập phân, bỏ trailing zero) — chống giòn golden test.

### 2.2 Bảng mappings (draft — CHỐT SAU B0 SPIKE, tick ✅ khi compile qua)

| elType (jxgType) | Macro mode | Coordinate mode |
|---|---|---|
| point | `\tkzDefPoint(x,y){A}` | `\coordinate (A) at (x,y);` + `\fill (A) circle (1.5pt)` + label |
| glider | `\tkzDefPoint(x,y){P}` + comment `% trên <cha>` | như point |
| intersection (LL) | `\tkzInterLL(A,B)(C,D)\tkzGetPoints{I}{gdH1}` chọn theo index ⚠️ spike `\tkzGetFirstPoint` | tính số |
| intersection (LC) | `\tkzInterLC(A,B)(O,P)\tkzGetPoints{…}{…}` ⚠️ spike nhánh/index | tính số |
| intersection (CC) | fallback `\tkzDefPoint(x,y){I} % giao 2 đường tròn` | tính số |
| segment | `\tkzDrawSegment(A,B)` | `\draw (A) -- (B);` |
| line | `\tkzDrawLine(A,B)` | `\draw ($(A)!s!…$) -- …;` (calc) |
| ray | `\tkzDrawLine[add=0 and 1](A,B)` ⚠️ spike đơn vị add | `\draw (A) -- ($(A)!2!(B)$);` |
| circle (circle) | `\tkzDrawCircle(O,A)` | `\draw (O) circle[radius=r];` |
| circle (circumcircle) | `\tkzDefCircle[circum](A,B,C)\tkzGetPoints{gdH}{gdH'}\tkzDrawCircle(gdH,gdH')` ⚠️ spike | tính tâm+bán kính |
| arc (circumcirclearc) | ⚠️ SPIKE các form `\tkzDrawArc`; dự phòng: tâm+góc tính số → `\tkzDrawArc[R]`/raw tikz arc | `\draw (S) arc[start angle,end angle,radius];` |
| polygon | `\tkzDrawPolygon[fill opts](A,B,C)` | `\draw[fill] (A)--(B)--cycle;` |
| angle | `\tkzMarkAngle[size=..](A,B,C)` (+fill) | arc nhỏ tính số tại đỉnh |
| text | `\node[anchor=south west] at (x,y) {content};` | như macro |
| midpoint | `\tkzDefMidPoint(A,B)\tkzGetPoint{M}` + draw point | tính số |
| perpendicular | `\tkzDefLine[orthogonal=through P](A,B)\tkzGetPoint{gdH}\tkzDrawLine(P,gdH)` ⚠️ spike key | tính số |
| perpbisector | `\tkzDefMidPoint` + orthogonal qua midpoint | tính số |
| parallel | `\tkzDefLine[parallel=through P](A,B)\tkzGetPoint{gdH}\tkzDrawLine(P,gdH)` ✅ skill | tính số |
| bisector | `\tkzDefLine[bisector](A,B,C)\tkzGetPoint{Z}\tkzDrawLine[add=0 and 2](B,Z)` ✅ skill | tính số |
| tangent (trên vòng) | `\tkzDefLine[tangent at=P](O)\tkzGetPoint{T}\tkzDrawLine(P,T)` ⚠️ spike | tính số |
| tangent (ngoài, idx i) | `\tkzDefLine[tangent from=P](O,A)\tkzGetPoints{T1}{T2}\tkzDrawLine(P,Ti)` ⚠️ spike | tính số |
| measurement length | `\tkzLabelSegment[pos=.5](A,B){$v$}` | node tại trung điểm |
| measurement angle | `\tkzLabelAngle[pos=.6](A,B,C){$v^\circ$}` | node trong cung |
| tickmark | `\tkzMarkSegments[mark=\|\|\|,size=.4](A,B)` | nét nhỏ vuông góc tính số |

### 2.3 Options model

```ts
interface ExportOptions {
  mode: 'macro' | 'coordinate';
  standalone: boolean;    // documentclass standalone vs bare tikzpicture
  comments: boolean;      // % comment elType + tên trước mỗi khối
  labels: boolean;        // xuất nhãn điểm
  measurements: boolean;  // xuất đo độ dài/góc/tick
  scale: number;          // [scale=…] tikzpicture
}
const DEFAULT_OPTIONS: ExportOptions = { mode:'macro', standalone:true, comments:true, labels:true, measurements:true, scale:1 };
```

### 2.4 Preview service (`src/tikzjax-preview.ts`)

- Lazy inject `<script src CDN @rod2ik/tikzjax>` đúng MỘT lần khi bấm Biên dịch (~15MB WASM — GPL: không bundle).
- Input luôn là output coordinate-mode; container shadow DOM do tikzjax tạo; cache `Map<hash(options+records+coords), svg>` trong phiên.
- Trạng thái: idle → loading (status bar + spinner nút) → done / error (thân thiện, gợi ý Copy/Tải vẫn dùng được).

## 3. Các bước triển khai

### B0 — Spike compile & chốt bảng mappings 🔨
**File:** `tests/tikz-spike/spike-macros.tex`, `tests/tikz-spike/spike-tikzjax.html`.

- [ ] `.tex` chứa TOÀN BỘ macro draft §2.2 dựng 1 hình tổng hợp (tam giác + cao/trung trực/phân giác/song song/vuông góc + tròn ngoại tiếp + cung 3P + 2 trường hợp tiếp tuyến + tick + đo + text) → `pdflatex -interaction=nonstopmode`
- [ ] HTML tĩnh nhúng TikZJax CDN biên dịch đoạn pure-TikZ coordinate qua Playwright (chờ SVG output) → chốt API nhúng (script tag / event / shadow DOM)
- [ ] Tick ✅ từng dòng bảng §2.2; ghi chú sửa đổi cú pháp phát hiện được

**Xong khi:** pdflatex compile sạch spike .tex; Playwright thấy SVG của TikZJax.

### B1 — Engine exporter lõi (macro mode)
**File:** `src/tikz/types.ts` (mới), `src/tikz/names.ts` (mới), `src/tikz/exporter.ts` (mới), unit test.

- [ ] types.ts: `ExportOptions`, `PointResolver`, defaults; names.ts: escape LaTeX (\ % $ # _ { } ~ ^), pool helper, resolve tên cha đệ quy
- [ ] exporter.ts: buildContext + phase DEF/DRAW/WRAP theo §2.1; đủ 19 elType macro-mode; style mapping (hex→xcolor/RGB, dash, width preset, fill opacity, visible)
- [ ] `src/tikz/exporter.test.ts`: escape, helper-pool tránh trùng, thứ tự cha-con, format số, vài mapping đơn giản
- [ ] Expose `exportTikZ` qua module; chưa đụng UI

**Kết quả mong đợi:** tsc/eslint/vitest sạch.

### B2 — Coordinate mode + golden-file tests
**File:** mở rộng `exporter.ts`; `tests/tikz/fixtures/*.json` + `tests/tikz/golden/*.tex`.

- [ ] Nhánh coordinate-mode pure TikZ (calc library cho line/ray; arc/tick/góc tính số từ math.ts)
- [ ] 15 fixtures: tam giác+nhãn · đường cao 3 cạnh+dấu vuông · trung trực · trung điểm · phân giác · song song · vuông góc · tiếp tuyến tại điểm trên vòng · 2 tiếp tuyến điểm ngoài · tròn tâm-điểm · ngoại tiếp · cung 3P · đa giác 4 đỉnh fill · góc+đo dài+tick 2 gạch+text · full-matrix (như undo-matrix 31 obj)
- [ ] Golden test: export(fixture, coords tĩnh) === file vàng (canonicalize CRLF→LF); script regenerate vàng khi chủ ý đổi format

**Kết quả mong đợi:** golden suite pass; cả 2 mode phủ đủ elType.

### B3 — Panel TikZ UI
**File:** `index.html` (thay placeholder panel phải), `src/ui/tikz-panel.ts` (mới), `src/main.ts`, `src/styles/app.css`, `scripts/e2e-tikz.mjs` (mới).

- [ ] Panel: select mode (macro/coordinate), checkboxes options, `<pre>` code (cập nhật khi đổi option/nút Refresh), nút Copy / Tải .tex / Biên dịch
- [ ] main.ts wiring resolver từ live board + debounce cập nhật code; status messages; `__geoDraw.exportTikZ()`
- [ ] e2e phần 1: đổi mode/options → code thay đổi; download event `.tex`; copy clipboard

**Kết quả mong đợi:** e2e-tikz phần 1 pass; regression cũ vẫn pass.

### B4 — Preview TikZJax
**File:** `src/tikzjax-preview.ts` (mới), sửa `ui/tikz-panel.ts`, e2e mở rộng.

- [ ] Lazy loader inject script CDN 1 lần; render vào container dưới code; cache theo hash; loading/error state; ghi chú "preview dựng từ chế độ tọa độ"
- [ ] Offline/fail CDN → error thân thiện, Copy/Download vẫn hoạt động
- [ ] e2e: mock injection (chặn network thật) assert pipeline + states

**Kết quả mong đợi:** preview hiển thị đúng hình ở chế độ coordinate; lỗi mạng không làm hỏng panel.

### B5 — Nghiệm thu tổng + PLAN.md
- [ ] Golden 15 hình × 2 mode pass; regression 4 e2e cũ + e2e-tikz pass
- [ ] `pdflatex` compile sạch từng golden macro-mode (script batch, log vào docs/)
- [ ] Overleaf thử 1 file (manual) — screenshot docs/
- [ ] tsc · eslint · vitest · build sạch; cập nhật PLAN.md (checklist GĐ4 + nhật ký)

## 4. Ma trận hình mẫu golden (15)

| # | Hình | elType chính được phủ |
|---|---|---|
| 1 | Tam giác ABC + nhãn | point, segment, polygon, labels |
| 2 | Tam giác + 3 đường cao + dấu vuông | altitude-foot/segment, right-angle |
| 3 | Trung trực AB | perpbisector |
| 4 | Trung điểm BC | midpoint |
| 5 | Phân giác góc B | bisector |
| 6 | Song song qua C | parallel |
| 7 | Vuông góc từ A xuống BC | perpendicular |
| 8 | Tiếp tuyến tại điểm trên vòng | tangent (on-circle) |
| 9 | 2 tiếp tuyến từ điểm ngoài | tangent (tangentto idx 0/1) |
| 10 | Đường tròn tâm O qua A | circle |
| 11 | Đường tròn ngoại tiếp tam giác | circumcircle |
| 12 | Cung qua 3 điểm | arc |
| 13 | Tứ giác fill | polygon + fill style |
| 14 | Góc mark + đo độ dài + tick 2 gạch + text | angle, measurement, tickmark, text |
| 15 | Full-matrix 31 đối tượng (kịch bản undo-matrix) | tất cả |

## 5. File thay đổi dự kiến

| Loại | File |
|---|---|
| Mới | `planGD4.md`, `tests/tikz-spike/*`, `src/tikz/{types,names,exporter}.ts` + test, `src/tikzjax-preview.ts`, `src/ui/tikz-panel.ts`, `tests/tikz/{fixtures,golden}/*`, `scripts/e2e-tikz.mjs` |
| Sửa | `index.html` (panel phải), `src/main.ts`, `src/styles/app.css`, `PLAN.md` |

## 6. Rủi ro & biện pháp

| Rủi ro | Biện pháp |
|---|---|
| Macro cung 3P chưa xác minh | B0 spike trước khi viết engine; fallback tính tâm+góc từ tọa độ |
| Cú pháp tkz đổi giữa các version (như tangent v3→v5) | Pin version trong preamble sinh ra; golden chốt output; ghi rõ version đã test (tkz-euclide 5.13c / MiKTeX 26.2) |
| TikZJax nặng/GPL/offline | Không bundle, lazy-load CDN khi bấm Biên dịch; exporter hoàn toàn độc lập preview |
| Tên user chứa ký tự LaTeX / đụng pool phụ | Escape tập trung ở names.ts; helper pool kiểm tra usedNames |
| Golden giòn vì float/format | fmtNumber chuẩn hóa 1 nơi; script regenerate vàng có chủ ý |
| Nhãn chồng chéo (heuristic 8 hướng) | Đơn giản ở GĐ4; tinh chỉnh GĐ5 polish; option tắt labels |

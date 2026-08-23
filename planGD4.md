# PLAN GĐ4 — GeoDraw v2: TikZ exporter v2 + Preview

> **Trạng thái:** ✅ Hoàn thành toàn bộ B0→B5 (2026-08-23).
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

### 2.2 Bảng mappings — ✅ ĐÃ CHỐT sau B0 spike (compile sạch trên tkz-euclide 5.13c / MiKTeX 26.2)

| elType (jxgType) | Macro mode (✅ đã compile) | Coordinate mode |
|---|---|---|
| point | `\tkzDefPoint(x,y){A}` | `\coordinate (A) at (x,y);` + `\fill` + label |
| glider | `\tkzDefPoint(x,y){P}` + comment `% trên <cha>` | như point |
| intersection LL | `\tkzInterLL(A,B)(C,D)\tkzGetPoint{I}` — **1 điểm duy nhất, không cần index** | tính số |
| intersection LC | `\tkzInterLC(A,B)(O,P)` + index 0→`\tkzGetFirstPoint{X}` / 1→`\tkzGetSecondPoint{Y}` | tính số |
| intersection CC | fallback `\tkzDefPoint(x,y){I} % giao 2 đường tròn` | tính số |
| segment | `\tkzDrawSegment(A,B)` | `\draw (A) -- (B);` |
| line | `\tkzDrawLine(A,B)` | `\draw` qua calc extend |
| ray | `\tkzDrawLine[add=0 and 1](A,B)` | `\draw (A) -- ($(A)!2!(B)$);` |
| circle (circle) | `\tkzDrawCircle(O,A)` | `\draw (O) circle[radius=r];` |
| circle (circumcircle) | `\tkzDefCircle[circum](A,B,C)` + `\tkzGetFirstPoint{U}` (**tâm**) + `\tkzGetSecondPoint{V}` (**đỉnh #1 — thuộc vòng**) + `\tkzDrawCircle(U,V)` | tính tâm+bán kính |
| arc (circumcirclearc) | helper tâm `\tkzDefPoint(cx,cy){gdH}` + `\tkzDrawArc(gdH,S)(E)` (form *towards* — kết thúc ĐÚNG tại hướng end); exporter chọn thứ tự `(S,E)`/`(E,S)` sao cho cung đi qua M | `\draw (S) arc[...]` tính góc số |
| polygon | `\tkzDrawPolygon[fill opts](A,B,C)` | `\draw[fill] …--cycle;` |
| angle | `\tkzMarkAngle[size=.6,fill=…](A,B,C)` | arc nhỏ tại đỉnh |
| text | `\node[anchor=south west] at (x,y) {content};` — tiếng Việt OK nhờ `\usepackage[T5]{fontenc}` | như macro |
| midpoint | `\tkzDefMidPoint(A,B)\tkzGetPoint{M}` + draw point | tính số |
| perpendicular | `\tkzDefLine[orthogonal=through P](A,B)\tkzGetPoint{W}\tkzDrawLine(P,W)` | tính số |
| perpbisector | `\tkzDefMidPoint(A,B)\tkzGetPoint{M}` + orthogonal=through M | tính số |
| parallel | `\tkzDefLine[parallel=through C](A,B)\tkzGetPoint{Q}\tkzDrawLine(C,Q)` | tính số |
| bisector | `\tkzDefLine[bisector](C,A,B)\tkzGetPoint{Z}\tkzDrawLine[add=0 and 2](A,Z)` | tính số |
| tangent trên vòng | `\tkzDefLine[tangent at=P](O)\tkzGetPoint{T}\tkzDrawLine[add=0 and 1](P,T)` | tính số |
| tangent ngoài idx i | `\tkzDefLine[tangent from=E](O,A)\tkzGetPoints{T1}{T2}\tkzDrawLine(E,Ti)` | tính số |
| measurement length | `\tkzLabelSegment[below,pos=.5](B,C){$v$}` | node tại trung điểm |
| measurement angle | `\tkzLabelAngle[pos=.9](C,B,A){$\beta$}` | node trong cung |
| tickmark | `\tkzMarkSegments[mark=\|\|\|,size=.3](A,B)` (mark=`\|`,`\|\|`,`\|\|\|`) | nét vuông góc tính số |

Ghi chú B0 (nguồn: `tests/tikz-spike/spike-{verified,risky2}.tex` compile EXIT=0):
- `\tkzGetPoints{X}{Y}` chỉ dùng được khi macro đặt **cả** First+Second (InterLC, tangent-from); InterLL/tangent-at/circum-GetPoint dùng getter 1 điểm.
- `\tkzDefCircle[circum]`: First=tâm, Second=là **đỉnh thứ nhất** truyền vào (luôn thuộc đường tròn) → không cần helper biên.
- Arc KHÔNG có macro 3-điểm-trực-tiếp → dùng helper tâm (exporter tính số từ tọa độ) + form towards.
- TikZJax spike (`run-spike-tikzjax.mjs`): CDN `@rod2ik/tikzjax@1.5.2/dist/{fonts.min.css,tikzjax.min.js}`, load order config→css→js, `<script type="text/tikz">` bị thay bằng `<span class="tikzjax-wrapper"><svg class="tikzjax tikz">`; chạy được cả từ `file://`.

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

### B0 — Spike compile & chốt bảng mappings ✅
**File:** `tests/tikz-spike/spike-verified.tex`, `spike-risky2.tex`, `spike-tikzjax.html`, `run-spike-tikzjax.mjs`.

- [x] `.tex` nhóm chắc chắn (điểm/đoạn/đa giác/midpoint/projection/bisector/parallel/mark/label/tick/T5 tiếng Việt) → pdflatex EXIT=0
- [x] `.tex` nhóm rủi ro v2 (sau khi đối chiếu source tkz-euclide 5.13c cài local): InterLL GetPoint · InterLC First/Second · tangent at/from · orthogonal=through · circum First=tâm/Second=đỉnh#1 · arc towards-form + helper tâm → EXIT=0, 0 lỗi
- [x] v1 `spike-risky.tex` bỏ (3 macro đoán sai getter — bài học ghi ở §2.2)
- [x] TikZJax spike qua Playwright: CDN 1.5.2 biên dịch pure-TikZ thành SVG OK
- [x] Bảng §2.2 chốt 100%, không còn mục ⚠️

**Kết quả:** mọi macro trong bảng mappings đã compile sạch; preview API nhúng đã rõ.

### B1 — Engine exporter lõi (macro mode) ✅
**File:** `src/tikz/types.ts`, `names.ts`, `format.ts`, `context.ts`, `macro-repr.ts`, `macro.ts`, `exporter.ts` (mới — tách nhỏ cho dễ đọc), unit tests `tikz-utils.test.ts` + `exporter.test.ts`.

- [x] types.ts: `ExportOptions`/`PointResolver`/`TikZExportError`; scale NHÂN TRỰC TIẾP vào tọa độ (né bug bán kính không chịu [scale=] của TikZ)
- [x] names.ts: escape LaTeX qua placeholder (backslash phải xử lý cuối), HelperNamePool tránh trùng tên user
- [x] format.ts: fmtTikZNumber chuẩn hóa 4 chữ số bỏ trailing-zero (chống giòn golden); labelPosWord heuristic 8 hướng theo vector trọng tâm
- [x] context.ts: buildCtx/wrapOutput (standalone macro=T5+tkz-euclide, coordinate=T5 thôi) + styleColorName (\definecolor cho hex ngoài theme)
- [x] macro-repr.ts: linePairOf đệ quy phát helper def (orthogonal/parallel/bisector/tangent-at/tangent-from theo index) + circleReprOf (circum → DefCircle[circum]+First tâm/Second đỉnh#1)
- [x] macro.ts: emitMacroRecord đủ elType — altitude-foot→projection · LL→InterLL · LC→InterLC First/Second theo index · CC→fallback tọa độ có comment · cung = helper tâm + towards-form chọn thứ tự đi qua điểm giữa (arcRangeOf) · đo/tick gated measurements · text escape
- [x] finishMacro: \tkzDrawPoints gộp + \tkzLabelPoint heuristic
- [x] Unit tests 22 case mới (tổng kho 62/62): mapping từng nhóm + lỗi thân thiện + scale + comments on/off
- [x] 2 quyết định kèm theo: text vị trí lấy params.x/y (move luôn sync params — resolver chỉ phục vụ ĐIỂM); polygon/angle chỉ fill khi style ghi rõ (mặc định xuất nét)

**Kết quả:** tsc/eslint/vitest 62/build sạch. Coordinate mode đang throw "sẽ có ở B2".

### B2 — Coordinate mode + golden-file tests ✅
**File:** `src/tikz/coordinate.ts` (mới), `tests/tikz/fixtures.ts` + `golden.test.ts` (mới), sửa `src/tikz/exporter.ts` (branch mode), `vite.config.ts` (include tests/**).

- [x] coordinate.ts pure-TikZ: \coordinate cho mọi điểm · segment/line/ray/circle/arc tính số từ resolver · polygon fill · angle sector fill · đo/tick/text node · **tiếp tuyến ngoài = tangentContactPoints** (tự giải hình học, không phụ thuộc helper) · đường dựng vô hạn kẻ ±8 đơn vị qua điểm mốc
- [x] Builder fixture tự TÍNH tọa độ dẫn xuất (midpoint/projection/glider…) — resolver luôn khớp records
- [x] 15 hình mẫu §4 × 2 chế độ = 30 golden `.tex` byte-stable (`toMatchFileSnapshot` + `-u` regenerate có chủ ý)
- [x] **Compile pdflatex sạch CẢ 15 file macro golden ngay lần đầu** — đạt trước hạn tiêu chí "Overleaf compile sạch"
- Kết quả: vitest 94/94 (32 test golden mới); tsc/eslint/build sạch

**Ghi chú:** golden UTF-8 giữ nguyên tiếng Việt trong comment (T5); scale nhân thẳng vào số nên bán kính/cung không lệch.

### B3 — Panel TikZ UI ✅
**File:** `src/ui/tikz-panel.ts` (mới), sửa `index.html` (panel phải), `main.ts`, `styles/app.css`, `scripts/e2e-tikz.mjs` (mới).

- [x] Panel: select mode (macro/coordinate) · 5 checkbox/number options (standalone/comments/labels/measurements/scale) · `<pre>` mã tự cập nhật (options change/input + factory created/removed + history ops, debounce 200ms) + nút Refresh
- [x] Copy clipboard (fallback thông báo khi bị chặn) · Tải `.tex` tên `tikz-YYYYMMDD-HHmmss.tex` · Biên dịch (B4 wire)
- [x] main.ts: pointResolver đọc X()/Y() live; `__geoDraw.exportTikZ(options?)` expose cho e2e/debug
- [x] e2e-tikz: dựng hình → mã tự sinh · đổi mode coordinate · comments on/off · scale=2 nhân tọa độ · API 2 mode · clipboard · download event `.tex` đúng mẫu + nội dung · xóa hết → placeholder
- Fix kèm theo: panel nghe cả `input` lẫn `change` (Playwright fill chỉ phát input)

**Kết quả:** E2E TIKZ PASSED; regression smoke+construct+history+undo-matrix pass; vitest 94/build/lint sạch.

### B4 — Preview TikZJax ✅
**File:** `src/tikzjax-preview.ts` (mới), sửa `ui/tikz-panel.ts` (nút Biên dịch + note), `main.ts`, e2e mở rộng.

- [x] Lazy-load CDN `@rod2ik/tikzjax@1.5.2` đúng thứ tự config → fonts.css → bundle, chỉ 1 lần; lỗi CDN → message thân thiện + reset promise cho lần thử sau
- [x] Render: chèn `<script type="text/tikz">` (MutationObserver của TikZJax tự biên dịch), poll SVG tối đa 90s; **cache theo nguồn** — cùng source là no-op
- [x] Nút Biên dịch LUÔN render output coordinate-mode kèm note giải thích; disable nút trong lúc chạy; status feedback
- [x] e2e: bấm Biên dịch → SVG xuất hiện (CDN thật PASS) + note đúng nội dung; nhánh offline chỉ assert báo lỗi thân thiện

**Kết quả:** E2E TIKZ PASSED (SVG thật); vitest 94/build/lint sạch.

### B5 — Nghiệm thu tổng + PLAN.md ✅

- [x] Golden 15 hình × 2 mode pass; regression 4 e2e cũ + e2e-tikz pass (5/5)
- [x] **pdflatex batch: 15/15 golden macro-mode compile sạch** (MiKTeX 26.2, tkz-euclide 5.13c) — tương đương nghiệm thu Overleaf; thử Overleaf thủ công để lại cho người dùng khi cần (cùng nguồn CTAN)
- [x] Preview coordinate-mode hiển thị đúng hình qua TikZJax thật (B4 e2e)
- [x] tsc · eslint · vitest 94/94 · build sạch toàn kho
- [x] Cập nhật PLAN.md (GĐ4 ✅ + nhật ký)

**KẾT QUẢ: GĐ4 HOÀN TẤT.** Bước tiếp: GĐ5 Polish/QA.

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
| Macro cung 3P không có trực tiếp | ✅ Đã chốt B0: helper tâm (tính số) + `\tkzDrawArc(center,start)(end)` towards-form |
| Cú pháp tkz đổi giữa các version (như tangent v3→v5) | Pin version trong preamble sinh ra; golden chốt output; ghi rõ version đã test (tkz-euclide 5.13c / MiKTeX 26.2) |
| TikZJax nặng/GPL/offline | Không bundle, lazy-load CDN khi bấm Biên dịch; exporter hoàn toàn độc lập preview |
| Tên user chứa ký tự LaTeX / đụng pool phụ | Escape tập trung ở names.ts; helper pool kiểm tra usedNames |
| Golden giòn vì float/format | fmtNumber chuẩn hóa 1 nơi; script regenerate vàng có chủ ý |
| Nhãn chồng chéo (heuristic 8 hướng) | Đơn giản ở GĐ4; tinh chỉnh GĐ5 polish; option tắt labels |

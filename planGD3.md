# PLAN GĐ3 — GeoDraw v2: Undo/Redo + IO

> **Trạng thái:** ⬜ Chưa bắt đầu — plan chi tiết, duyệt xong sẽ triển khai theo thứ tự B1→B6.
>
> Phạm vi (theo `PLAN.md` §5): command/construction-log; **Ctrl+Z/Y đầy đủ**; save/load `.json`; context menu hoàn chỉnh; export PNG/SVG từ SVG DOM.
>
> **Nghiệm thu tổng:** undo/redo mọi loại thao tác không lỗi; save→load tái tạo 100%.

## 0. Quyết định thiết kế đã chốt

| Vấn đề | Quyết định |
|---|---|
| Kiến trúc undo/redo | **Replay-rebuild** — op list + cursor, mỗi undo/redo dựng lại hình từ log (đúng nguyên lý "truncate/replay" của PLAN.md §3) |
| Nội dung file `.json` | **Chỉ trạng thái hiện tại** (`records[]`), KHÔNG lưu lịch sử ops → sau load history reset, không undo ngược về hình cũ |
| Vị trí nút Save/Open/Export | **Header**, cạnh `#undoBtn/#redoBtn` |

## 1. Hiện trạng — ràng buộc từ code (GĐ2 vừa xong)

| Thực tế kiểm chứng | Hệ quả cho GĐ3 |
|---|---|
| `ConstructionLog`: chỉ append `CreationRecord` + `markRemoved()` **phá thân record** (filter khỏi `records`, uid chỉ vào `removals`) — chưa có cursor/stack | Không thể reconstruct từ log hiện tại → phải refactor thành HistoryManager giữ nguyên op tuần tự |
| Đã log đủ **create** (mọi tạo đi qua `factory.manage()`, `uid === element.id` JSXGraph); style merge sẵn vào `record.params.style` từ GĐ2 | Nền tạo/xóa tốt; style sống sót qua replay/save không cần thêm việc |
| **Chưa log**: kéo/move điểm, rename (`renameElement` không đụng record; record cũng chưa có field name) | Cần thêm op `move`/`rename`; thêm `name?` vào `CreationRecord` |
| `shortcuts.ts:45` — `if (ctrl/meta/alt) return` nuốt mọi tổ hợp trừ Ctrl+D; `#undoBtn/#redoBtn` đã có trong header nhưng disabled, không nơi nào tham chiếu | Wiring thuần: thêm nhánh Ctrl+Z/Y **trước** dòng 45 + enable/disable nút |
| `createIntersectionNear` (`base-tool.ts:101–121`) tạo→xóa giao điểm thăm dò **qua factory** → log dính cặp create/remove rác trong thao tác bình thường | Cần chế độ transient/silent trong factory để giao điểm thăm dò không vào log |
| Tên điểm nằm trên `element.name` + `NameRegistry` (pool A..Z,A1.., release khi xóa); JSXGraph chấp nhận attr `{id}` khi `board.create` | Replay/load truyền `{id: record.uid, name}` → id + tên ổn định tuyệt đối |
| Không có: `io/`, handler `contextmenu`, modal, export; `window.__geoDraw = { factory }` duy nhất | Xây mới toàn bộ; mở rộng `__geoDraw` cho e2e |
| Renderer SVG mặc định, nav bar off, copyright off; grid/axes là board objects | Export sạch từ DOM được ngay |

## 2. Thiết kế lõi — Op list + Cursor + Rebuild

### 2.1 Mô hình op

```ts
type HistoryOp =
  | { type: 'create'; record: CreationRecord }        // record có name?, params.style?
  | { type: 'remove'; uid: string }
  | { type: 'move';   uid: string; from: Vec2; to: Vec2 }
  | { type: 'style';  uid: string; style: StylePatch }
  | { type: 'rename'; uid: string; from: string; to: string };
```

- Mỗi op chỉ chứa dữ liệu chiều xuôi — **không cần hàm inverse** vì rebuild luôn chơi lại từ đầu.
- Thứ tự append = thứ tự tạo thật ⇒ cha luôn đứng trước con (invariant của factory từ GĐ1) ⇒ replay đúng phụ thuộc.

### 2.2 HistoryManager (thay `construction-log.ts`)

```ts
class HistoryManager {
  private ops: HistoryOp[] = [];
  private cursor = 0;                    // số op đang áp dụng; 0 ≤ cursor ≤ ops.length
  push(op): void                         // truncate phần redo phía sau cursor rồi append
  canUndo / canRedo: boolean             // cursor > 0 / cursor < ops.length
  undo(): void   // cursor--; emit
  redo(): void   // cursor++; emit
  replaceAll(ops): void                  // dùng khi load file
  clear(): void
  subscribe(l): () => void               // main.ts dùng enable/disable nút
}
```

### 2.3 Rebuild pipeline

```
undo()/redo()
  → cancelActiveTool() + selection.clear()      // tool nhiều bước có state cũ sẽ hỏng hình
  → factory.setInteractivity(true)              // về trạng thái pointer tool
  → history.suppress = true                     // replay KHÔNG tự push op nữa
  → factory.clearAll()                          // removeObject toàn bộ managed + ghost, reset NameRegistry
  → for op of ops[0..cursor):
       create → factory.instantiate(op.record)
       remove → factory.remove(getElementById(uid))
       move/style/rename → apply setter tương ứng
  → history.suppress = false; emit
```

- Lý do chọn replay thay vì command-inverse: **1 code path duy nhất** cho mọi loại op — không phải viết inverse cho cascade remove / tangent 2 nhánh / altitude foot… → ít bug surface nhất, đạt tiêu chí "mọi thao tác không lỗi". Chi phí O(n) mỗi lần với n < vài trăm object là không đáng kể.
- Coalesce drag: move op **cùng uid đang ở đỉnh list** (và cursor === ops.length) → cập nhật `to` thay vì push ⇒ 1 gesture kéo = 1 op.
- Giới hạn `ops.length ≤ ~1000`, vượt thì cắt đầu (giữ đơn giản, phòng performance).

## 3. Các bước triển khai

### B1 — Engine: nền móng history ✅
**File:** `src/engine/history.ts` (mới), sửa `types.ts`, `engine/factory.ts`, gỡ `engine/construction-log.ts`.

- [x] `types.ts`: `CreationRecord` thêm `name?: string`; định nghĩa `HistoryOp`, `StylePatch`, `ProjectFile`
- [x] `factory.ts`:
  - `manage()` tự capture `element.name` vào record; hỗ trợ `reuse` (dùng lại record của op khi replay)
  - `instantiate(record)` — switch theo `elType`, tái dùng đúng code path `create*` (altitude/perpbisector/tách builder riêng dựng lại helper ẩn), truyền attrs `{id: record.uid, name}`; trả element
  - `clearAll()` — removeObject toàn bộ managed (+ghost), reset `NameRegistry`, phát onRemoved cho panel
  - `setLogging(false)` khi rebuild (`rebuildFromHistory`) — replay không push op
  - Giao điểm thăm dò: **không cần sửa base-tool** — HistoryManager.push tự squash cặp create→remove liền kề cùng uid về net-zero (thay cho transient mode, ít code hơn cùng hiệu quả)
  - `renameElement` đồng bộ `record.name` + push op rename; `setStyle` push op style; `notifyMoved()` push op move (coalesce ở history)
  - Bổ sung params thiếu để replay/save trung dung: glider/text `{x,y}`, perpbisector `midpointUid`, angle-measurement `armUids`
- [x] Unit test vitest `history.test.ts`: coalesce move, squash create→remove, cursor undo/redo, cắt đuôi redo, chặn push lúc replay, round-trip serialize/replaceAll (11 test)

**Kết quả:** tsc/eslint/vitest (30/30)/build sạch; e2e smoke + construct regression pass trên bản mới.

### B2 — Log đủ + wiring Ctrl+Z/Y
**File:** `tools/pointer-tool.ts`, `ui/shortcuts.ts`, `main.ts`.

- [ ] Drag tracking: pointerdown (khi pointer tool, hit point/glider/text draggable) → snapshot vị trí; pointerup → diff → push `move` (coalesce). Glider: spike nhỏ xác nhận apply `{x,y}` qua `setPositionDirectly`/`moveTo` giữ constraint trên đối tượng mang
- [ ] `shortcuts.ts`: nhánh **trước dòng 45** — Ctrl+Z → undo, Ctrl+Shift+Z / Ctrl+Y → redo, preventDefault
- [ ] `main.ts`: khởi tạo HistoryManager; subscribe → enable/disable `#undoBtn/#redoBtn`; undo/redo chạy rebuild pipeline (§2.3) + status message "Hoàn tác: …" / "Làm lại: …"
- [ ] `__geoDraw.history` expose cho e2e/debug console

**Xong khi:** kéo điểm → Ctrl+Z về đúng vị trí cũ; tạo/xóa/rename/style đều undo/redo được qua phím lẫn nút header.

### B2 — Log đủ + wiring Ctrl+Z/Y ✅
**File:** `tools/drag-tracking.ts` (mới), sửa `tools/pointer-tool.ts`(không cần), `ui/shortcuts.ts`, `main.ts`.

- [x] Drag tracking (`installDragTracking`): pointerdown trên managed draggable (point/glider/text) khi pointer tool → snapshot; window pointerup → diff → `factory.notifyMoved()`; guard stale element khi board rebuild giữa chừng. Glider: `setPosition` tự project lên đối tượng mang ✓
- [x] `shortcuts.ts`: nhánh Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y trước guard modifier, preventDefault
- [x] `main.ts`: `performUndo/Redo` = cancel tool + clear selection + history.undo/redo (trigger rebuild qua callback); nút `#undoBtn/#redoBtn` enable/disable + title mô tả op qua `history.subscribe`; status "Hoàn tác: …" / "Làm lại: …"
- [x] Batch undo: thêm `{type:'batch'}` vào `HistoryOp`; `factory.remove()` bọc begin/endBatch → xóa cascade nhiều phần tử = **1 đơn vị undo**; `appliedOps()` trải phẳng khi replay
- [x] 2 bug thật sửa trong lúc nghiệm thu:
  - **Shared mutable record**: record của managed và op trong history từng là cùng tham chiếu — move/rename/style mutate làm sai snapshot replay → `manage()` clone sâu khi push, `instantiate()` làm việc trên bản sao
  - **instantiate thiếu áp style**: record có `params.style` (đổi sau khi tạo) chưa được setAttribute lại khi dựng lại → đã bổ sung
- [x] e2e `scripts/e2e-history.mjs` (phạm vi B2): undo hết→rỗng + nút disable đúng · redo giữ nguyên uid · kéo A undo/redo vị trí khớp · rename/style/cascade undo trọn đơn vị

**Kết quả:** tsc/eslint/vitest (33/33)/build sạch; e2e smoke + construct regression pass.

### B3 — Save/Load `.json` ✅
**File:** `src/io/project-io.ts` (mới), sửa `engine/types.ts`, `engine/factory.ts`, `ui/shortcuts.ts`, `main.ts`, `index.html`.

- Format v1 (chỉ trạng thái): `{app:'geodraw', version:1, savedAt, records[]}` — cha trước con
- [x] `serializeProject(records)` — deep-clone; `parseProjectFile(text)` — validate nghiêm (JSON/app/version/records/uid/jxgType/elType ∈ GEO_ELEMENT_TYPES/parentIds/params/trùng uid) + **tái dựng record sạch theo trật tự key chuẩn** để save→load JSON byte-stable
- [x] `factory.restoreRecords(records)` — clearAll → instantiate tuần tự dưới logging off; load flow: confirm khi có dữ liệu → input file ẩn → restore → `history.replaceAll([])`
- [x] Header: nút Save (`fa-floppy-disk`)/Open (`fa-folder-open`) + input ẩn `#openProjectInput`; Ctrl+S/Ctrl+O
- [x] `__geoDraw.projectToJson()/loadFromText()` cho e2e/debug
- [x] Unit test `project-io.test.ts` (6 case) + e2e mở rộng: Save tải file đúng mẫu `hinh-hoc-YYYYMMDD-HHmmss.json`; phá hình→mở lại qua **filechooser thật (kèm dialog confirm)** tái tạo 100% records canonical-equal; history reset; tệp hỏng bị từ chối không mất hình

**Kết quả:** tsc/eslint/vitest (39/39)/build sạch; e2e history+smoke+construct pass.

### B4 — Context menu hoàn chỉnh ✅
**File:** `src/ui/context-menu.ts` (mới), sửa `ui/shortcuts.ts`, `main.ts`, `styles/app.css`.

- [x] `ContextMenuUI`: fixed-position, clamp viewport, tự đóng khi click ngoài / Esc (capture, chặn lan tới shortcuts) / resize
- [x] Menu phần tử/selection: Đổi tên… (single) · Nhân bản Ctrl+D · Ẩn/Hiện (toggle cả selection) · Xóa Del (danger). Canvas trống: Chọn tất cả Ctrl+A · Phóng vừa màn hình · Xóa tất cả… (confirm, danger)
- [x] Hành động dùng chung được tách ra cho shortcuts + menu (delete/duplicate/selectAll); right-click chọn đúng target (hit → select; trống → clear); Ctrl+A mới trong shortcuts
- [x] 2 bug sửa khi nghiệm thu:
  - `.context-menu{display:flex}` đè attr `[hidden]` của UA → thêm `.context-menu[hidden]{display:none}`
  - Batch lồng nhau: begin/end của `factory.remove()` đóng nhầm bracket ngoài ("Xóa tất cả" tách nhiều đơn vị undo) → chuyển sang **đếm độ sâu, chỉ bracket ngoài cùng commit**
- [x] **Sửa thiết kế kèm theo**: sau load file, history gieo baseline create-ops → undo hành động đầu tiên quay về đúng trạng thái đã mở (trước đó undo đầu quét sạch về rỗng)
- [x] e2e: Xóa qua menu cascade+undo · Chọn tất cả/Ctrl+A · Esc đóng · Ẩn · Xóa-tất-cả = 1 đơn vị undo

**Kết quả:** tsc/eslint/vitest (40/40)/build sạch; e2e history+smoke+construct pass.

### B5 — Export PNG/SVG ⬜

### B5 — Export PNG/SVG ✅
**File:** `src/io/image-export.ts` (mới), sửa `io/project-io.ts`, `engine/board.ts`, `engine/factory.ts`, `main.ts`, `index.html`.

- [x] `serializeSvg()` — clone root `<svg>` của `#jxgbox`, bảo đảm xmlns + width/height, **loại foreignObject** (artifact JSXGraph khiến canvas tainted khi raster)
- [x] SVG: tải `hinh-hoc-<stamp>.svg` (`image/svg+xml`); PNG: blob SVG → `Image` → canvas ×2 nền trắng → toBlob → tải `.png`
- [x] Header: nút Export SVG (`fa-file-code`) / Export PNG (`fa-file-image`) cạnh Save/Open; status báo lỗi thân thiện
- [x] **Quyết định quan trọng**: label/text JSXGraph mặc định render overlay HTML (NGOÀI svg) → chuyển mặc định sang `display:'internal'` (board-level + POINT_ATTRS.label + text/measurement attrs) → *what you see is what you export*, chữ nằm trong `<text>` thật
- [x] e2e section 11: download event đúng mẫu tên file; SVG chứa đủ label điểm (đọc động theo trạng thái); PNG signature + size hợp lệ

**Kết quả:** tsc/eslint/vitest (40/40)/build sạch; e2e history+smoke+construct pass.

### B6 — Test & nghiệm thu tổng ⬜

### B6 — Test & nghiệm thu

- [ ] `scripts/e2e-history.mjs` (Playwright, cùng pattern smoke/construct):
  1. Dựng tam giác ABC + đường cao + trung trực + đo độ dài/góc + tick + text (tận dụng kịch bản construct)
  2. Undo từng bước → assert count/elType sau mỗi bước; undo hết → board rỗng, pool tên reset (điểm mới ra tên A)
  3. Redo hết → deep-equal records trước/sau (uid, elType, jxgType, parentIds, params.style, name)
  4. Kéo A → undo → scrCoords khớp vị trí cũ; redo → khớp vị trí mới
  5. Rename P→Q → undo/redo tên đúng
  6. Đổi màu/ẩn → undo phục hồi style
  7. Xóa A cascade → undo khôi phục đủ cây phụ thuộc
  8. Save (API exposed lấy JSON) → loadFromJSON → deep-equal records
  9. Right-click điểm → Xóa qua menu; right-click canvas → Chọn tất cả
  10. Click Export SVG/PNG → Playwright bắt download event, kiểm tra tên file + content chứa `<svg`
- [ ] Regression: `e2e-smoke.mjs` + `e2e-construct.mjs` vẫn pass
- [ ] `tsc --noEmit` · `eslint .` · `vitest run` · `vite build` sạch
- [ ] Cập nhật `PLAN.md`: tick checklist GĐ3 + ghi chú kỹ thuật mới + nhật ký tiến độ

## 4. Ma trận undo phải cover (đối chiếu nghiệm thu)

| Thao tác | Undo kỳ vọng |
|---|---|
| Tạo điểm tự do / glider / giao điểm / trung điểm | Biến mất; tên trả về pool (điểm kế tiếp ra tên đúng thứ tự) |
| Tạo đoạn/thẳng/tia/tròn (2 kiểu)/arc/đa giác/góc/văn bản | Biến mất; con phụ thuộc (nếu có) cũng biến mất |
| 8 phép dựng GĐ2 (gồm tiếp tuyến 1/2 nhánh, đường cao foot+segment) | Khôi phục/ngược lại đúng cấu trúc, kể cả helper ẩn nội bộ |
| Kéo điểm (free/glider) | Vị trí trước gesture |
| Xóa cascade (nhiều managed) | Toàn bộ cây quay lại đúng thứ tự, tên đúng |
| Rename | Tên cũ (kể cả trường hợp tên bị element khác chiếm giữa chừng) |
| Style màu/nét/đứt/fill/ẩn-hiện + đo + tick toggle | Trạng thái trước |
| Duplicate Ctrl+D | Bản sao biến mất |

## 5. File thay đổi dự kiến

| Loại | File |
|---|---|
| Mới | `src/engine/history.ts`, `src/io/project-io.ts`, `src/io/image-export.ts`, `src/ui/context-menu.ts`, `src/engine/history.test.ts`, `scripts/e2e-history.mjs` |
| Sửa | `src/engine/types.ts`, `src/engine/factory.ts` (instantiate/clearAll/suppress/transient/name), `src/engine/construction-log.ts` (thay bởi history), `src/tools/base-tool.ts` (transient intersect), `src/tools/pointer-tool.ts` (drag tracking, Ctrl+A), `src/ui/shortcuts.ts` (Ctrl+Z/Y/S/O/A), `src/main.ts` (wire tất cả), `index.html` (nút Save/Open/Export + input file), `src/styles/app.css` (menu) |

## 6. Rủi ro & biện pháp

| Rủi ro | Biện pháp |
|---|---|
| Glider kéo theo tham số, không phải {x,y} tự do | Spike đầu B2; fallback apply qua `point.moveTo()` rồi verify constraint |
| JSXGraph không tôn trọng attr `{id}` khi create | Fallback: map uid cũ→mới trong suốt quá trình replay |
| Undo khi tool khác active làm hỏng state | Cancel tool + setInteractivity(pointer) trước rebuild (pipeline §2.3) |
| Replay sai thứ tự phụ thuộc | Invariant "cha trước con" từ thứ tự append; instantiate tái dùng đúng `create*` nên helper ẩn tự đúng |
| File json lạ/hỏng/version khác | Validate nghiêm + try/catch, thông báo status bar, board giữ nguyên |
| Ops phình do thao tác nhỏ | Coalesce move; transient mode cho thăm dò; cap ~1000 ops |

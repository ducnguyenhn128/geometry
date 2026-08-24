# GĐ5-B3 — Bug-bash desktop: checklist + kết quả

> Ngày chạy: 2026-08-24 · Chromium (Playwright) 1280×800 · build production qua `vite preview`.
>
> Phương pháp: các mục có sẵn trong 6 script e2e được **chạy lại regression**; các nhánh
> chưa phủ được tự động hóa thêm trong **`scripts/e2e-bugbash.mjs`**. Kết quả từng mục
> ghi ngay trên dòng checklist.

## 1. Sửa trước khi checklist

| Việc | Kết quả |
|---|---|
| Footer stale "JSXGraph engine · GĐ2" | ✅ Đổi thành "JSXGraph engine · GeoDraw v2" (`index.html`) |
| Badge version `v2-dev` | ✅ Đổi thành `v2` |
| **BUG #1 (thật, tìm thấy trong bugbash)** | Thông báo lỗi thân thiện bị **hint của tool ghi đè ngay lập tức**: `setStatus(lỗi)` chạy TRƯỚC `reset()` mà `reset()` luôn `setStatus(hint)` ⇒ người dùng không bao giờ thấy lỗi. Vá ở **4 tool**: Tiếp tuyến (điểm trong vòng), Đường tròn ngoại tiếp & Cung 3P (3 điểm thẳng hàng), Phân giác (3 điểm thẳng hàng) — chuyển `setStatus` xuống sau `reset()` (`tangent-tool.ts`, `basic-shape-tools.ts`, `bisector-tool.ts`). Bắt được nhờ probe tự động trong `e2e-bugbash.mjs`. |

## 2. Checklist thao tác chính

### Tạo đối tượng & phép dựng
| Mục | Cách kiểm | Kết quả |
|---|---|---|
| Tạo đủ 19 elType | `e2e-undo-matrix.mjs` (hình mẫu 31 obj phủ 19/19) | ✅ PASS |
| 8 phép dựng — nhánh chính | `e2e-construct.mjs` | ✅ PASS |
| Tiếp tuyến — điểm NGOÀI vòng → 2 tiếp tuyến | `e2e-construct.mjs` | ✅ PASS |
| Tiếp tuyến — điểm TRONG vòng → lỗi thân thiện, 0 tạo mới | `e2e-bugbash.mjs` (qua tool + probe factory) | ✅ PASS (sau fix BUG #1) |
| Tiếp tuyến — điểm TRÊN vòng → đúng 1 tiếp tuyến | `e2e-bugbash.mjs` (glider + createTangents) | ✅ PASS |
| 3 điểm thẳng hàng: ngoại tiếp / cung / phân giác → lỗi thân thiện | `e2e-bugbash.mjs` + code-review chỗ setStatus/reset | ✅ PASS (sau fix BUG #1) |
| Giao điểm 2 đường không cắt → báo "không cắt nhau" | `intersect-tool.ts` (status giữ nguyên bước, không reset đè) + e2e-construct | ✅ PASS |

### Undo/redo · xóa · nhân bản · rename
| Mục | Cách kiểm | Kết quả |
|---|---|---|
| Undo/redo mọi loại op (create/move/rename/style/remove/batch) | `e2e-history.mjs`, `e2e-undo-matrix.mjs` | ✅ PASS |
| Xóa cascade giảm đúng số, 1 đơn vị undo | `e2e-smoke.mjs`, `e2e-undo-matrix.mjs` | ✅ PASS |
| Duplicate điểm/văn bản; giới hạn loại khác | `e2e-history.mjs` + `e2e-bugbash.mjs` (chọn segment Ctrl+D → "Chỉ nhân bản được…") | ✅ PASS |
| Rename trùng tên bị chặn, tên cũ giữ nguyên | `e2e-construct.mjs` + `e2e-bugbash.mjs` (renameElement→false) | ✅ PASS |

### Save/load/export
| Mục | Cách kiểm | Kết quả |
|---|---|---|
| Save/load round-trip deep-equal records | `e2e-history.mjs` | ✅ PASS |
| Mở file hỏng → thông báo lỗi, hình hiện tại không mất | `e2e-history.mjs` | ✅ PASS |
| Export SVG/PNG đúng chữ (label trong `<text>`) | `e2e-history.mjs` | ✅ PASS |

### Panel TikZ
| Mục | Cách kiểm | Kết quả |
|---|---|---|
| Mode/options/copy/download | `e2e-tikz.mjs` | ✅ PASS |
| Biên dịch preview TikZJax | `e2e-tikz.mjs` (SVG thật qua CDN) | ✅ PASS |
| Xóa hết đối tượng → placeholder quay lại | `e2e-bugbash.mjs` (xóa-all rồi chờ debounce 200ms) | ✅ PASS |
| Hình rỗng ban đầu → placeholder | `e2e-bugbash.mjs` | ✅ PASS |

### Context menu · phím tắt · luồng tool nhiều bước
| Mục | Cách kiểm | Kết quả |
|---|---|---|
| Context menu canvas + phần tử (mở/clamp/đóng) | `e2e-history.mjs` (GĐ3-B4 suite) + `e2e-bugbash.mjs` (Esc đóng menu) | ✅ PASS |
| Bảng phím tắt đầy đủ (tool + Ctrl-Z/Y/S/O/D/A…) | registry-driven, phủ trong 6 e2e | ✅ PASS |
| Esc giữa chừng tool nhiều bước → hủy sạch, không rác | `e2e-bugbash.mjs` (đa giác dở → Esc → count không đổi) | ✅ PASS |
| Enter đóng đa giác đúng | `e2e-bugbash.mjs`, `e2e-smoke.mjs` | ✅ PASS |

### Edge cases
| Mục | Cách kiểm | Kết quả |
|---|---|---|
| Zoom cực đại/cực tiểu rồi Fit, vẽ tiếp OK | `e2e-bugbash.mjs` (+25 in, −30 out, Fit) | ✅ PASS |
| Hình rỗng: save cảnh báo, zoomFit không crash | `e2e-bugbash.mjs` | ✅ PASS |
| Resize cửa sổ giữa chừng (1280→900→1600), vẽ tiếp OK | `e2e-bugbash.mjs` | ✅ PASS |
| Xóa tất cả: confirm cancel → giữ nguyên; accept → về 0 | `e2e-bugbash.mjs` (dialog dismiss/accept) | ✅ PASS |
| Hình 150 obj: load/undo/pick trong ngưỡng | `perf-check.mjs --assert` (B0/B1, xem `perf-GD5.md`) | ✅ PASS |

## 3. Tổng kết

- **1 bug thật tìm thấy & vá**: thông báo lỗi thân thiện bị hint đè mất (4 tool).
- Toàn bộ checklist **PASS** sau fix; regression: 6/6 e2e + vitest 94/94 + tsc/eslint/build sạch.

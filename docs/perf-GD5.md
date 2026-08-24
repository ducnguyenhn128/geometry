# GĐ5 — Hiệu năng: đo trước/sau tối ưu

> Script đo: `node scripts/perf-check.mjs --objects=N [--assert]` (Playwright + Chromium headless).
> Fixture: lưới đoạn ngang/dọc cắt nhau (nhiều giao điểm tiềm năng) + điểm rải + đường tròn/ngoại tiếp + đa giác 6 đỉnh + trung điểm, sinh qua `__geoDraw.factory`.

## Môi trường đo

- Ngày: 2026-08-24 · Windows · Playwright Chromium headless · viewport 1280×800
- Fixture mặc định 150 obj = 19 đoạn ngang × 19 dọc (38 curve) + phụ kiện → 41 curve/polygon
- Fixture 300 obj = 44 × 44 (88 curve) → 91 curve/polygon

## Baseline TRƯỚC tối ưu (B0 — trước khi sửa picker/main/UI)

| Chỉ số @ fixture | 150 obj | 300 obj | Mục tiêu (§2.3 planGD5) |
|---|---:|---:|---|
| `pick()` p50 mỗi lần | 0.40 ms | 1.40 ms | — |
| `pick()` **p95** mỗi lần | **0.60 ms** | **2.20 ms** | **< 5 ms @ ≥150 obj** ✅ đã đạt từ baseline |
| `pick()` max | 0.90 ms | 3.20 ms | — |
| Kéo điểm — rAF delta p50 / p95 / max | 16.7 / 16.7 / 33.3 ms | 16.7 / 16.8 / 16.8 ms | không giật, p95 < 32 ms ✅ |
| `loadFromText` (min 3 lần) | 267.5 ms | 869.4 ms | ≤ 1 s @ 150 obj ✅ |
| `projectToJson` (min 5 lần) | 0.10 ms | 0.30 ms | — |
| Undo 1 bước (replay toàn bộ, min 3 lần) | 232.3 ms | 828.1 ms | ≤ 500 ms @ 150 obj ✅ |

Hit phân bố khi quét lưới 240 vị trí @150 obj: point=15 · giao điểm=56 · object=15 · none=154.

## Đọc kết quả & quyết định phạm vi B1

- `pick()` ở 150 obj **đã đạt mục tiêu < 5 ms ngay từ baseline** (p95 0.6 ms). Tăng gấp đôi fixture lên 300 obj chỉ làm pick tăng ~3.7× (O(k²) trên cặp curve), vẫn trong ngưỡng.
- Theo kế hoạch §B0 ("kỳ vọng pick p95 đã > 5ms ở 150 obj — nếu không, thu hẹp phạm vi B1") ⇒ **giữ nguyên các tối ưu rủi ro thấp đã chốt trong §0**, bỏ ý định nâng cấp sâu:
  - ✅ Làm: gộp 2 lượt build maps+primitives thành 1/pick (bỏ double work rõ ràng trong code); prefilter candidates trước pair-wise (an toàn về mặt toán, §2.1); rAF-coalesce pointermove (bỏ pick thừa giữa các frame); coalesce refresh ObjectList/PropertyPanel theo rAF (N notify → 1 render).
  - ❌ Không làm: cache xuyên move (rủi ro stale — §6); đụng `setInteractivity` diff (không nằm hot path).

## SAU tối ưu (B1 — đo 2026-08-24, cùng máy/môi trường)

| Chỉ số @ fixture | 150 obj (baseline → sau) | 300 obj (baseline → sau) |
|---|---|---|
| `pick()` p50 | 0.40 → **0.10 ms** | 1.40 → **0.20 ms** |
| `pick()` p95 | 0.60 → **0.20 ms** ✅ | 2.20 → **0.30 ms** ✅ |
| `pick()` max | 0.90 → 0.90 ms | 3.20 → 0.90 ms |
| Kéo điểm rAF p95 | 16.7 → 16.7 ms ✅ | 16.8 → 16.8 ms ✅ |
| `loadFromText` | 267.5 → **163.1 ms** ✅ | 869.4 → **493.6 ms** |
| Undo 1 bước | 232.3 → **143.3 ms** ✅ | 828.1 → **478.6 ms** |

- Phân bố hit khi quét lưới **giống hệt baseline** (point=15 · giao điểm=56 · object=15 · none=154 @150 obj) ⇒ prefilter không đổi kết quả smart-pick; 5/5 e2e cũ pass.
- Nguyên nhân thắng lợi: bỏ 2 lượt build maps+primitives/pick; pair-wise chỉ trên ứng viên qua prefilter (O(k²) thay vì O(n²)); pointermove pick theo rAF thay vì từng event; N notify UI → 1 render/frame (load/undo đỡ N lần dựng lại DOM).

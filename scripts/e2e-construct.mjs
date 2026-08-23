import { chromium } from 'playwright';

const BASE = process.env.BASE_URL ?? 'http://localhost:4173/';
const errors = [];

const box = async (page) => page.locator('#jxgbox').boundingBox();
const toPx = (b, [fx, fy]) => [b.x + b.width * fx, b.y + b.height * fy];
const ptOnSeg = ([ax, ay], [bx, by], t) => [ax + (bx - ax) * t, ay + (by - ay) * t];
const mid = (p1, p2) => ptOnSeg(p1, p2, 0.5);

const clickCanvas = async (page, b, frac) => {
  const [x, y] = toPx(b, frac);
  await page.mouse.move(x, y);
  await page.mouse.click(x, y);
  await page.waitForTimeout(60);
};
const clickPx = async (page, x, y) => {
  await page.mouse.move(x, y);
  await page.mouse.click(x, y);
  await page.waitForTimeout(60);
};
const useTool = async (page, keyword) => {
  await page.locator(`#toolGroup .tool-btn[title*="${keyword}"]`).first().click();
};

const readState = (page) =>
  page.evaluate(() => {
    const managed = window.__geoDraw.factory.getAllManaged();
    return {
      counts: managed.reduce((acc, m) => {
        acc[m.record.elType] = (acc[m.record.elType] ?? 0) + 1;
        return acc;
      }, {}),
      points: managed
        .filter((m) => ['point', 'glider', 'intersection', 'midpoint'].includes(m.record.elType))
        .map((m) => ({
          uid: m.uid,
          role: m.record.params.role ?? null,
          parentIds: m.record.parentIds,
          name: m.element.name,
          x: m.element.X(),
          y: m.element.Y(),
          scr: m.element.coords.scrCoords.slice(1),
        })),
      lines: managed
        .filter((m) => m.element.point1 && m.element.point2)
        .map((m) => ({
          uid: m.uid,
          elType: m.record.elType,
          role: m.record.params.role ?? null,
          parentIds: m.record.parentIds,
          a: { x: m.element.point1.X(), y: m.element.point1.Y() },
          b: { x: m.element.point2.X(), y: m.element.point2.Y() },
          aScr: m.element.point1.coords.scrCoords.slice(1),
          bScr: m.element.point2.coords.scrCoords.slice(1),
        })),
    };
  });

const dot = (u, v) => u.x * v.x + u.y * v.y;
const dir = (a, b) => {
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  return { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
};
const dirPx = ([ax, ay], [bx, by]) => {
  const dx = bx - ax;
  const dy = by - ay;
  const len = Math.hypot(dx, dy) || 1;
  return [dx / len, dy / len];
};
const rotate90 = ([dx, dy]) => [-dy, dx];
const distPointToLine = (p, a, b) => {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  return Math.abs((b.x - a.x) * (a.y - p.y) - (a.x - p.x) * (b.y - a.y)) / len;
};
const run = async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`console: ${msg.text()}`);
  });

  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForSelector('#jxgbox svg');
  await page.waitForTimeout(300);
  const b = await box(page);

  // --- Tam giác ABC + 3 cạnh ---
  const A = [0.28, 0.28];
  const Bp = [0.72, 0.3];
  const C = [0.5, 0.72];

  await useTool(page, 'Điểm');
  for (const p of [A, Bp, C]) await clickCanvas(page, b, p);

  await useTool(page, 'Đoạn thẳng');
  await clickCanvas(page, b, A);
  await clickCanvas(page, b, Bp);
  await clickCanvas(page, b, Bp);
  await clickCanvas(page, b, C);
  await clickCanvas(page, b, C);
  await clickCanvas(page, b, A);

  let s = await readState(page);
  if (s.counts.point !== 3 || s.counts.segment !== 3)
    errors.push(`Kỳ vọng 3 điểm + 3 đoạn, nhận: ${JSON.stringify(s.counts)}`);

  // Điểm mẫu trên mỗi cạnh: t=0.5 dành riêng cho phép dựng "trung điểm thật"
  // (luôn rơi đúng trung điểm hình học bất kể bấm ở đâu) — các lượt "chọn cạnh"
  // khác dùng t lệch để không trùng điểm vừa tạo.
  const midBC = mid(Bp, C);
  const midAB = mid(A, Bp);
  const bcPick = ptOnSeg(Bp, C, 0.3);
  const caPick = ptOnSeg(C, A, 0.3);
  const abPick = ptOnSeg(A, Bp, 0.3);

  // --- Tiếp tuyến: đường tròn nhỏ + điểm ngoài — dựng ở góc riêng (0.92,0.08),
  // tách xa tam giác/các đường vô hạn qua A để tránh nhiễu khi bấm chọn.
  const circCenter = [0.92, 0.08];
  const circBoundary = [0.92, 0.03];
  const tangentPt = [0.97, 0.14];
  await useTool(page, 'Đường tròn (tâm');
  await clickCanvas(page, b, circCenter);
  await clickCanvas(page, b, circBoundary);
  await useTool(page, 'Điểm');
  await clickCanvas(page, b, tangentPt);

  const [ccx, ccy] = toPx(b, circCenter);
  const [cbx, cby] = toPx(b, circBoundary);
  const r = Math.hypot(cbx - ccx, cby - ccy);

  await useTool(page, 'Tiếp tuyến');
  await clickPx(page, ccx - r, ccy); // điểm khác trên biên đường tròn (chọn "đường tròn")
  await clickCanvas(page, b, tangentPt); // điểm ở ngoài đường tròn nhỏ này
  const afterTangent = await readState(page);
  if ((afterTangent.counts.tangent ?? 0) !== 2)
    errors.push(`Kỳ vọng 2 tiếp tuyến (điểm ngoài), nhận: ${afterTangent.counts.tangent}`);

  // --- Trung điểm (đoạn BC) ---
  await useTool(page, 'Trung điểm');
  await clickCanvas(page, b, midBC);
  s = await readState(page);
  if ((s.counts.midpoint ?? 0) !== 1) errors.push('Trung điểm BC không được tạo');

  // --- Trung trực (đoạn AB, 1 bước) ---
  await useTool(page, 'Đường trung trực');
  await clickCanvas(page, b, midAB);
  s = await readState(page);
  if ((s.counts.perpbisector ?? 0) !== 1) errors.push('Trung trực AB không được tạo');

  // --- Vuông góc (đường BC + điểm A, thứ tự đường trước) ---
  await useTool(page, 'Đường vuông góc');
  await clickCanvas(page, b, bcPick);
  await clickCanvas(page, b, A);
  s = await readState(page);
  if ((s.counts.perpendicular ?? 0) !== 1) errors.push('Đường vuông góc qua A không được tạo');
  else {
    const perp = s.lines.find((l) => l.elType === 'perpendicular');
    const bcSeg = s.lines.find((l) => l.uid === perp.parentIds[0]);
    if (bcSeg) {
      const dPerp = dir(perp.a, perp.b);
      const dBc = dir(bcSeg.a, bcSeg.b);
      if (Math.abs(dot(dPerp, dBc)) > 0.02) errors.push('Đường vuông góc không thực sự ⟂ BC');
    }
  }

  // --- Song song (điểm A trước, đường BC sau) ---
  await useTool(page, 'Đường song song');
  await clickCanvas(page, b, A);
  await clickCanvas(page, b, bcPick);
  s = await readState(page);
  if ((s.counts.parallel ?? 0) !== 1) errors.push('Đường song song qua A không được tạo');

  // --- Đường cao từ A, B, C ---
  await useTool(page, 'Đường cao');
  await clickCanvas(page, b, A);
  await clickCanvas(page, b, bcPick);
  await useTool(page, 'Đường cao');
  await clickCanvas(page, b, Bp);
  await clickCanvas(page, b, caPick);
  await useTool(page, 'Đường cao');
  await clickCanvas(page, b, C);
  await clickCanvas(page, b, abPick);
  s = await readState(page);
  const altitudeSegs = s.lines.filter((l) => l.elType === 'segment' && l.role === 'altitude');
  if (altitudeSegs.length !== 3) errors.push(`Kỳ vọng 3 đoạn đường cao, nhận ${altitudeSegs.length}`);

  // --- Phân giác từ A (cánh B - đỉnh A - cánh C) ---
  await useTool(page, 'Phân giác');
  await clickCanvas(page, b, Bp);
  await clickCanvas(page, b, A);
  await clickCanvas(page, b, C);
  s = await readState(page);
  if ((s.counts.bisector ?? 0) !== 1) errors.push('Phân giác từ A không được tạo');

  // --- Giao điểm: đường vuông góc (⟂BC qua A) × đường trung trực (AB) ---
  {
    const beforeIntersect = s.counts.intersection ?? 0;
    const perp = s.lines.find((l) => l.elType === 'perpendicular');
    const pb = s.lines.find((l) => l.elType === 'perpbisector');
    if (!perp || !pb) {
      errors.push('Thiếu đường vuông góc/trung trực để kiểm thử tool Giao điểm');
    } else {
      // Bấm gần A (trên đường ⟂BC) và gần trung điểm AB (trên đường trung trực) —
      // hướng tính trực tiếp từ tọa độ pixel của các điểm gốc (BC, AB), không
      // phụ thuộc point1/point2 nội bộ (tọa độ thuần nhất) mà JSXGraph tự sinh.
      const [aPxX, aPxY] = toPx(b, A);
      const [mPxX, mPxY] = toPx(b, midAB);
      const [pdx, pdy] = rotate90(dirPx(toPx(b, Bp), toPx(b, C)));
      const [bdx, bdy] = rotate90(dirPx(toPx(b, A), toPx(b, Bp)));
      await useTool(page, 'Giao điểm');
      await clickPx(page, aPxX + pdx * 60, aPxY + pdy * 60);
      await clickPx(page, mPxX + bdx * 60, mPxY + bdy * 60);
      const afterIntersect = await readState(page);
      if ((afterIntersect.counts.intersection ?? 0) <= beforeIntersect)
        errors.push('Giao điểm (⟂BC qua A) × (trung trực AB) không được tạo');
    }
  }

  // --- Hiển thị đo: chọn đoạn AB → "Hiện độ dài" ---
  await useTool(page, 'Chọn / Di chuyển');
  await clickCanvas(page, b, abPick);
  await page.locator('.property-panel button:text-is("Hiện độ dài")').click();

  // --- Góc BAC + "Hiện số đo" ---
  await useTool(page, 'Góc');
  await clickCanvas(page, b, Bp);
  await clickCanvas(page, b, A);
  await clickCanvas(page, b, C);

  await useTool(page, 'Chọn / Di chuyển');
  await clickCanvas(page, b, A);
  const angleBtn = page.locator('.property-panel button:text-is("Hiện số đo")');
  if (await angleBtn.count()) await angleBtn.click();

  // --- Dấu bằng cạnh: chọn AB → 1 vạch ---
  await clickCanvas(page, b, abPick);
  const tickRow = page.locator('.property-panel .prop-row', { hasText: 'Dấu bằng cạnh' });
  if (await tickRow.count()) await tickRow.locator('button:text-is("1")').click();

  const afterMeasure = await readState(page);
  if ((afterMeasure.counts.measurement ?? 0) < 1) errors.push('Không tạo được số đo (độ dài/góc)');
  if ((afterMeasure.counts.tickmark ?? 0) !== 1) errors.push('Không tạo được dấu bằng cạnh');

  // --- Đổi tên nhãn điểm A ---
  await clickCanvas(page, b, A);
  const renameInput = page.locator('.property-panel .prop-input');
  if (await renameInput.count()) {
    await renameInput.fill('P');
    await renameInput.dispatchEvent('change');
  }
  const afterRename = await readState(page);
  if (!afterRename.points.some((p) => p.name === 'P')) errors.push('Đổi tên nhãn A → P thất bại');

  // --- Nghiệm thu: kéo A (nay tên P) → phụ thuộc (vuông góc/đường cao/phân giác) chạy theo ---
  const ptP = afterRename.points.find((p) => p.name === 'P') ?? afterRename.points.find((p) => p.name === 'A');
  const [px, py] = ptP.scr;
  await page.mouse.move(b.x + px, b.y + py);
  await page.mouse.down();
  await page.mouse.move(b.x + px + 60, b.y + py - 50, { steps: 10 });
  await page.mouse.up();
  await page.waitForTimeout(250);

  const afterDrag = await readState(page);
  const ptAfter = afterDrag.points.find((p) => p.name === 'P');
  if (Math.hypot(ptAfter.x - ptP.x, ptAfter.y - ptP.y) < 0.05) {
    errors.push('Kéo P không làm điểm di chuyển');
  }
  const perpAfter = afterDrag.lines.find((l) => l.elType === 'perpendicular');
  const bcAfter = afterDrag.lines.find((l) => perpAfter && l.uid === perpAfter.parentIds[0]);
  if (perpAfter && bcAfter) {
    const dPerp = dir(perpAfter.a, perpAfter.b);
    const dBc = dir(bcAfter.a, bcAfter.b);
    if (Math.abs(dot(dPerp, dBc)) > 0.02) errors.push('Đường vuông góc không còn ⟂ BC sau khi kéo P');
    if (distPointToLine(ptAfter, perpAfter.a, perpAfter.b) > 0.05)
      errors.push('Đường vuông góc không chạy theo P sau khi kéo');
  }

  await page.screenshot({ path: 'docs/e2e-construct.png' });
  await browser.close();

  if (errors.length > 0) {
    console.error('\nLỖI PHÁT HIỆN:');
    for (const e of [...new Set(errors)]) console.error(' -', e);
    process.exit(1);
  }
  console.log('\nE2E CONSTRUCT PASSED - 8 phép dựng + đo + đổi tên hoạt động đúng');
};

run().catch((e) => {
  if (errors.length > 0) {
    console.error('LỖI ĐÃ GHI NHẬN TRƯỚC KHI CRASH:');
    for (const err of [...new Set(errors)]) console.error(' -', err);
  }
  console.error('E2E CONSTRUCT FAILED:', e.message);
  process.exit(1);
});

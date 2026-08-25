// GĐ7 e2e: (1) đổi cỡ chữ theo đối tượng qua panel Thuộc tính — nhãn điểm,
// văn bản, số đo; sống sót qua undo/redo + save/load; TikZ không đổi;
// (2) pan bằng kéo chuột trái trên vùng trống (tool Chọn) + chuột giữa ở
// mọi tool — % zoom giữ nguyên, hình đứng yên trong thế giới, không phá
// kéo-điểm / Shift+pan built-in / wheel-zoom.
import { chromium } from 'playwright';

const BASE = process.env.BASE_URL ?? 'http://localhost:4173/';

const errors = [];
const ok = (cond, msg) => {
  if (!cond) errors.push(msg);
};

const run = async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`console: ${msg.text()}`);
  });
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForSelector('#jxgbox svg');
  await page.waitForTimeout(300);

  const box = await page.locator('#jxgbox').boundingBox();

  // ── 1. Tạo đối tượng có chữ: điểm, văn bản, đo độ dài ──────────────────────
  await page.evaluate(() => {
    const f = window.__geoDraw.factory;
    const p = f.createFreePoint(2, 2); // nhãn "A"
    const t = f.createText(0, -4, 'Xin chào');
    const a = f.createFreePoint(-2, 3);
    const b = f.createFreePoint(-1, 1);
    const s = f.createSegment(a, b);
    const m = f.createLengthMeasurement(s);
    window.__gd7 = { point: p.id, text: t.id, measure: m.id };
  });
  await page.waitForTimeout(250);

  const fontOf = (kind) =>
    page.evaluate((k) => {
      const el = window.__geoDraw.factory.getElementById(window.__gd7[k]);
      if (!el) return null;
      if (el.label && el.hasLabel) return el.label.getAttribute('fontSize');
      return typeof el.getAttribute('fontSize') === 'number'
        ? el.getAttribute('fontSize')
        : null;
    }, kind);

  // JSXGraph internal text đặt font-size qua INLINE STYLE (không phải attr
  // `font-size`) → phải đọc getComputedStyle; trả về dạng "15px".
  const svgFontSizeOfContent = (content) =>
    page.evaluate((txt) => {
      for (const node of document.querySelectorAll('#jxgbox svg text')) {
        if ((node.textContent ?? '').trim() === txt) return getComputedStyle(node).fontSize;
      }
      return null;
    }, content);

  ok((await fontOf('point')) === 13, `nhãn điểm mặc định phải 13, nhận ${await fontOf('point')}`);
  ok((await fontOf('text')) === 14, `văn bản mặc định phải 14, nhận ${await fontOf('text')}`);
  ok(
    (await fontOf('measure')) === 13,
    `số đo mặc định phải 13, nhận ${await fontOf('measure')}`,
  );

  const tikzBefore = await page.evaluate(() => window.__geoDraw.exportTikZ({}));

  // ── 2. Nhãn điểm: chọn → A+ ×2 → 13→15, SVG <text> cập nhật ────────────────
  await page.evaluate(() => {
    const el = window.__geoDraw.factory.getElementById(window.__gd7.point);
    window.__geoDraw.selection.set([el]);
  });
  await page.waitForTimeout(150);
  const plusBtn = page.locator('.property-panel .font-size-row .btn').last();
  ok(await plusBtn.count(), 'không thấy nút tăng cỡ chữ cho điểm được chọn');
  await plusBtn.click();
  await plusBtn.click();
  await page.waitForTimeout(200);
  const pointFontAfter = await fontOf('point');
  console.log(`[font] nhãn điểm 13 → ${pointFontAfter}, SVG A font-size=${await svgFontSizeOfContent('A')}`);
  ok(pointFontAfter === 15, `A+ ×2 phải đưa nhãn điểm lên 15, nhận ${pointFontAfter}`);
  ok(
    (await svgFontSizeOfContent('A')) === '15px',
    `SVG <text> nhãn A không cập nhật (=${await svgFontSizeOfContent('A')})`,
  );

  // ── 3. Văn bản + số đo ──────────────────────────────────────────────────────
  await page.evaluate(() => {
    const f = window.__geoDraw.factory;
    window.__geoDraw.selection.set([f.getElementById(window.__gd7.text)]);
  });
  await page.waitForTimeout(150);
  // GĐ11: text đổi cỡ qua 5 chip preset (stepper A−/A+ chỉ còn cho điểm/số đo)
  const smallChip = page.locator('.property-panel .btn[title*="(22px)"]');
  ok(await smallChip.count(), 'không thấy chip cỡ chữ preset cho văn bản');
  await smallChip.click(); // → preset small = 22px
  await page.waitForTimeout(150);
  const textFontAfter = await fontOf('text');
  ok(textFontAfter === 22, `chip small phải đưa văn bản lên 22, nhận ${textFontAfter}`);

  await page.evaluate(() => {
    const f = window.__geoDraw.factory;
    window.__geoDraw.selection.set([f.getElementById(window.__gd7.measure)]);
  });
  await page.waitForTimeout(150);
  await page.locator('.property-panel .font-size-row .btn').last().click(); // 13 → 14
  await page.waitForTimeout(150);
  const measureFontAfter = await fontOf('measure');
  ok(measureFontAfter === 14, `số đo A+ ×1 phải lên 14, nhận ${measureFontAfter}`);
  console.log(`[font] text=${textFontAfter}, measurement=${measureFontAfter}`);

  // Clamp biên: A− liên tục tới sàn 8
  for (let i = 0; i < 10; i++) {
    await page.locator('.property-panel .font-size-row .btn').first().click();
  }
  await page.waitForTimeout(150);
  const clamped = await fontOf('measure');
  ok(clamped === 8, `cỡ chữ phải chặn tại 8, nhận ${clamped}`);

  // ── 4. Undo/redo từng bước style ────────────────────────────────────────────
  await page.evaluate(() => window.__geoDraw.history.undo()); // về 9
  await page.waitForTimeout(120);
  const afterUndo = await fontOf('measure');
  ok(afterUndo === 9, `undo cỡ chữ phải về 9, nhận ${afterUndo}`);
  await page.evaluate(() => window.__geoDraw.history.redo());
  await page.waitForTimeout(120);
  ok((await fontOf('measure')) === 8, 'redo cỡ chữ phải về 8');

  // ── 5. Save/load: fontSize sống sót qua instantiate ─────────────────────────
  const json = await page.evaluate(() => window.__geoDraw.projectToJson());
  await page.evaluate((text) => window.__geoDraw.loadFromText(text, 'roundtrip'), json);
  await page.waitForTimeout(250);
  const reloadedPoint = await fontOf('point');
  const reloadedMeasure = await fontOf('measure');
  ok(reloadedPoint === 15, `load lại file phải giữ cỡ nhãn điểm 15, nhận ${reloadedPoint}`);
  ok(reloadedMeasure === 8, `load lại file phải giữ cỡ số đo 8, nhận ${reloadedMeasure}`);
  console.log(`[font] sau load: point=${reloadedPoint}, measure=${reloadedMeasure} ✔`);

  // ── 6. TikZ output KHÔNG đổi khi chỉ sửa cỡ chữ ────────────────────────────
  const tikzAfter = await page.evaluate(() => window.__geoDraw.exportTikZ({}));
  ok(tikzBefore === tikzAfter, 'mã TikZ bị thay đổi dù chỉ chỉnh cỡ chữ');
  ok(tikzBefore.includes('tkzDefPoint'), 'TikZ sanity check thất bại');

  await page.screenshot({ path: 'docs/e2e-gd7-font.png' });

  // ── 7. PAN — tool Chọn + kéo vùng trống trái ────────────────────────────────
  // Làm sạch: xóa hết đối tượng để vùng trống dễ tìm
  await page.evaluate(() => {
    const f = window.__geoDraw.factory;
    for (const m of [...f.getAllManaged()]) f.remove(m.element);
  });
  await page.waitForTimeout(200);

  await page.locator('#toolGroup .tool-btn[title*="Chọn"]').first().click();

  // Vùng trống xác nhận bằng pickAt
  const emptyRelX = Math.round(box.width * 0.72);
  const emptyRelY = Math.round(box.height * 0.7);
  const emptyWorld = await page.evaluate(
    ({ x, y }) => window.__geoDraw.screenToWorld(x, y),
    { x: emptyRelX, y: emptyRelY },
  );
  const emptyPick = await page.evaluate(
    ({ x, y }) => window.__geoDraw.pickAt(x, y).target,
    emptyWorld,
  );
  ok(emptyPick === 'none', `vùng test pan phải trống, pick=${emptyPick}`);

  const absX = box.x + emptyRelX;
  const absY = box.y + emptyRelY;
  await page.mouse.move(absX, absY);
  await page.waitForTimeout(120);

  const bbBefore = await page.evaluate(() => window.__geoDraw.board.jxgBoard.getBoundingBox());
  const zoomBefore = await page.evaluate(() => window.__geoDraw.boardZoom());

  await page.mouse.down();
  const dxPx = 130;
  const dyPx = -85;
  for (let i = 1; i <= 6; i++) {
    await page.mouse.move(absX + (dxPx * i) / 6, absY + (dyPx * i) / 6);
    await page.waitForTimeout(16);
  }
  await page.mouse.up();
  await page.waitForTimeout(200);

  const bbAfter = await page.evaluate(() => window.__geoDraw.board.jxgBoard.getBoundingBox());
  const zoomAfterPan = await page.evaluate(() => window.__geoDraw.boardZoom());
  const spanBefore = bbBefore[2] - bbBefore[0];
  const scale = spanBefore / box.width;
  const expDx = -dxPx * scale;
  const expDy = dyPx * scale; // kéo lên ⇒ khung nhìn dịch xuống world y+
  const gotDx = bbAfter[0] - bbBefore[0];
  const gotDy = bbAfter[1] - bbBefore[1];
  console.log(
    `[pan] kéo trái Δbb=(${gotDx.toFixed(3)}, ${gotDy.toFixed(3)}) kỳ vọng≈(${expDx.toFixed(3)}, ${expDy.toFixed(3)})`,
  );
  ok(Math.abs(gotDx - expDx) < spanBefore * 0.03, `pan ngang sai lệch: got ${gotDx}, exp ${expDx}`);
  ok(Math.abs(gotDy - expDy) < spanBefore * 0.03, `pan dọc sai lệch: got ${gotDy}, exp ${expDy}`);
  ok(zoomAfterPan === zoomBefore, `pan không được đổi % zoom: ${zoomBefore} → ${zoomAfterPan}`);
  ok(
    !(await page.evaluate(() => document.getElementById('jxgbox').classList.contains('panning'))),
    'class .panning còn sót sau pointerup',
  );

  // ── 8. Kéo TRÊN điểm với tool Chọn vẫn là kéo điểm, KHÔNG pan ───────────────
  // Tạo điểm ngay tại vị trí màn hình đã biết rồi kéo từ đó.
  const dragRelX = Math.round(box.width * 0.35);
  const dragRelY = Math.round(box.height * 0.4);
  const dragWorld = await page.evaluate(
    ({ x, y }) => window.__geoDraw.screenToWorld(x, y),
    { x: dragRelX, y: dragRelY },
  );
  await page.evaluate(
    ({ x, y }) => window.__geoDraw.factory.createFreePoint(x, y),
    dragWorld,
  );
  await page.waitForTimeout(150);
  const bbStable = await page.evaluate(() => window.__geoDraw.board.jxgBoard.getBoundingBox());
  await page.mouse.move(box.x + dragRelX, box.y + dragRelY);
  await page.mouse.down();
  for (let i = 1; i <= 5; i++) {
    await page.mouse.move(box.x + dragRelX + i * 12, box.y + dragRelY - i * 8);
    await page.waitForTimeout(16);
  }
  await page.mouse.up();
  await page.waitForTimeout(200);
  const bbAfterObjDrag = await page.evaluate(
    () => window.__geoDraw.board.jxgBoard.getBoundingBox(),
  );
  ok(
    Math.abs(bbAfterObjDrag[0] - bbStable[0]) < 1e-6 &&
      Math.abs(bbAfterObjDrag[1] - bbStable[1]) < 1e-6,
    'kéo trên điểm không được làm dịch khung nhìn',
  );

  // ── 9. Chuột giữa = pan ở MỌI tool (đang là tool khác) ─────────────────────
  await page.locator('#toolGroup .tool-btn[title*="Đoạn thẳng"]').first().click();
  const midX = box.x + Math.round(box.width * 0.5);
  const midY = box.y + Math.round(box.height * 0.55);
  await page.mouse.move(midX, midY);
  await page.waitForTimeout(120);
  const bbMidBefore = await page.evaluate(
    () => window.__geoDraw.board.jxgBoard.getBoundingBox(),
  );
  await page.mouse.down({ button: 'middle' });
  for (let i = 1; i <= 6; i++) {
    await page.mouse.move(midX - i * 10, midY + i * 6);
    await page.waitForTimeout(16);
  }
  await page.mouse.up({ button: 'middle' });
  await page.waitForTimeout(200);
  const bbMidAfter = await page.evaluate(
    () => window.__geoDraw.board.jxgBoard.getBoundingBox(),
  );
  const movedMid =
    Math.abs(bbMidAfter[0] - bbMidBefore[0]) + Math.abs(bbMidAfter[1] - bbMidBefore[1]);
  console.log(`[pan] chuột giữa Δ=${movedMid.toFixed(3)} (span ${(bbMidAfter[2] - bbMidAfter[0]).toFixed(3)})`);
  ok(movedMid > (bbMidAfter[2] - bbMidAfter[0]) * 0.02, 'chuột giữa không pan được');

  // Tool vẽ vẫn hoạt động bình thường sau pan: vẽ đoạn mới, đếm tăng
  const countBeforeSeg = parseInt(
    await page.locator('#objectCount').textContent(),
    10,
  );
  await page.mouse.click(midX + 60, midY - 40);
  await page.mouse.click(midX + 160, midY + 20);
  await page.waitForTimeout(200);
  const countAfterSeg = parseInt(
    await page.locator('#objectCount').textContent(),
    10,
  );
  ok(countAfterSeg > countBeforeSeg, `vẽ đoạn sau pan thất bại (${countBeforeSeg}→${countAfterSeg})`);

  // ── 10. Wheel-zoom regression + Shift+kéo (pan built-in JSXGraph) ──────────
  const zoomPreWheel = await page.evaluate(() => window.__geoDraw.boardZoom());
  await page.mouse.wheel(0, -120);
  await page.waitForTimeout(200);
  ok(
    (await page.evaluate(() => window.__geoDraw.boardZoom())) > zoomPreWheel * 1.05,
    'wheel-zoom hỏng sau khi thêm pan',
  );

  await page.keyboard.down('Shift');
  await page.mouse.move(midX, midY);
  await page.mouse.down();
  for (let i = 1; i <= 6; i++) {
    await page.mouse.move(midX + i * 15, midY);
    await page.waitForTimeout(16);
  }
  await page.mouse.up();
  await page.keyboard.up('Shift');
  await page.waitForTimeout(200);
  const bbShift = await page.evaluate(() => window.__geoDraw.board.jxgBoard.getBoundingBox());
  const shiftMoved =
    Math.abs(bbShift[0] - bbMidAfter[0]) + Math.abs(bbShift[1] - bbMidAfter[1]);
  ok(shiftMoved > 0.01, `Shift+kéo (pan built-in) không hoạt động, Δ=${shiftMoved}`);

  await page.screenshot({ path: 'docs/e2e-gd7-pan.png' });
  await browser.close();

  if (errors.length) {
    console.error('\nE2E GĐ7 FAIL:');
    for (const e of errors) console.error(' ✗ ' + e);
    process.exit(1);
  }
  console.log('\nE2E GĐ7 PASS ✔');
};

run().catch((e) => {
  console.error(e);
  process.exit(1);
});

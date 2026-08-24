// GĐ9 e2e: (1) cỡ chữ tổng thể — cụm A−/[100%]/A+ ở header nhân lên MỌI chữ
// trên canvas (nhãn điểm / văn bản / số đo) kể cả chữ tạo SAU khi đổi scale;
// không vào undo history; persist qua save/load (`fontScale`) + mở file cũ
// thiếu trường vẫn chạy; clamp tại biên preset. (2) Kéo nhãn điểm bằng chuột
// ở tool Chọn — nhãn dời, ĐIỂM GỐC đứng yên, khung nhìn không dịch (không pan),
// bấm vào nhãn không deselect lựa chọn đang có.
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

  // Helper trong trang: đọc cỡ chữ hiệu lực của đối tượng managed
  const fontOf = (kind) =>
    page.evaluate((k) => {
      const el = window.__geoDraw.factory.getElementById(window.__gd9[k]);
      if (!el) return null;
      return window.__geoDraw.factory.readFontSize(el);
    }, kind);

  const computedFsOfContent = (content) =>
    page.evaluate((txt) => {
      for (const node of document.querySelectorAll('#jxgbox svg text')) {
        if ((node.textContent ?? '').trim() === txt) return getComputedStyle(node).fontSize;
      }
      return null;
    }, content);

  const makeFixture = () =>
    page.evaluate(() => {
      const f = window.__geoDraw.factory;
      const p = f.createFreePoint(2, 2); // nhãn A
      const t = f.createText(0, -4, 'Xin chào');
      const a = f.createFreePoint(-2, 3);
      const b = f.createFreePoint(-1, 1);
      const s = f.createSegment(a, b);
      const m = f.createLengthMeasurement(s);
      window.__gd9 = { point: p.id, text: t.id, measure: m.id };
    });

  // ── 1. Mặc định: scale 100%, hiển thị "100%", font gốc 13/14/13 ────────────
  ok(
    (await page.locator('#fontScaleValue').textContent()) === '100%',
    `hiển thị mặc định phải 100%, nhận ${await page.locator('#fontScaleValue').textContent()}`,
  );
  await makeFixture();
  await page.waitForTimeout(250);
  ok((await fontOf('point')) === 13, `nhãn điểm mặc định 13, nhận ${await fontOf('point')}`);
  ok((await fontOf('text')) === 14, `văn bản mặc định 14, nhận ${await fontOf('text')}`);
  ok((await fontOf('measure')) === 13, `số đo mặc định 13, nhận ${await fontOf('measure')}`);

  // ── 2. A+ → 125%: mọi chữ hiện có ×1.25 + SVG cập nhật ─────────────────────
  const undoDisabledBefore = await page.locator('#undoBtn').isDisabled();
  const historyOpsBefore = await page.evaluate(
    () => window.__geoDraw.history.appliedOps().length,
  );
  await page.locator('#fontScalePlus').click();
  await page.waitForTimeout(200);
  ok(
    (await page.locator('#fontScaleValue').textContent()) === '125%',
    `A+ phải lên 125%, nhận ${await page.locator('#fontScaleValue').textContent()}`,
  );
  ok((await fontOf('point')) === 16, `nhãn điểm ×1.25 → 16, nhận ${await fontOf('point')}`);
  ok((await fontOf('text')) === 18, `văn bản ×1.25 → 18, nhận ${await fontOf('text')}`);
  ok((await fontOf('measure')) === 16, `số đo ×1.25 → 16, nhận ${await fontOf('measure')}`);
  ok(
    (await computedFsOfContent('A')) === '16px',
    `SVG <text> nhãn A phải 16px, nhận ${await computedFsOfContent('A')}`,
  );
  // Không ghi history op
  ok(
    (await page.evaluate(() => window.__geoDraw.history.appliedOps().length)) ===
      historyOpsBefore,
    'đổi cỡ chữ tổng thể KHÔNG được push history op',
  );
  ok(
    (await page.locator('#undoBtn').isDisabled()) === undoDisabledBefore,
    'trạng thái nút undo đổi sau A+/A−',
  );

  // ── 3. Chữ tạo SAU khi đổi scale cũng nhân scale ───────────────────────────
  await page.evaluate(() => {
    window.__gd9.pointAfter = window.__geoDraw.factory.createFreePoint(5, 5).id;
  });
  await page.waitForTimeout(150);
  ok(
    (await fontOf('pointAfter')) === 16,
    `nhãn điểm tạo sau scale phải 16, nhận ${await fontOf('pointAfter')}`,
  );

  // ── 4. A− quay lại 100%: fonts về gần đúng gốc (ratio ngược) ───────────────
  await page.locator('#fontScaleMinus').click();
  await page.waitForTimeout(200);
  ok(
    (await page.locator('#fontScaleValue').textContent()) === '100%',
    'A− phải về 100%',
  );
  ok((await fontOf('point')) === 13, `nhãn điểm về 13, nhận ${await fontOf('point')}`);
  ok((await fontOf('text')) === 14, `văn bản về 14, nhận ${await fontOf('text')}`);

  // ── 5. Clamp sàn preset: A− liên tục dừng ở 75% ────────────────────────────
  for (let i = 0; i < 4; i++) await page.locator('#fontScaleMinus').click();
  await page.waitForTimeout(150);
  ok(
    (await page.locator('#fontScaleValue').textContent()) === '75%',
    `sàn phải là 75%, nhận ${await page.locator('#fontScaleValue').textContent()}`,
  );
  ok((await fontOf('point')) === 10, `nhãn điểm ở 75% phải 10, nhận ${await fontOf('point')}`);
  await page.locator('#fontScaleMinus').click();
  await page.waitForTimeout(120);
  ok(
    (await page.locator('#fontScaleValue').textContent()) === '75%',
    'A− tại sàn không được giảm tiếp',
  );
  // Về 100% cho các test sau
  await page.locator('#fontScalePlus').click();
  await page.waitForTimeout(120);
  ok((await fontOf('point')) === 13, `về 100% nhãn điểm phải 13, nhận ${await fontOf('point')}`);

  // ── 6. Save/load giữ fontScale; chữ mới sau load đúng default nhân scale ───
  await page.locator('#fontScalePlus').click(); // 125%
  await page.locator('#fontScalePlus').click(); // 150%
  await page.waitForTimeout(150);
  ok(
    (await page.evaluate(() => window.__geoDraw.fontScale())) === 1.5,
    'fontScale nội bộ phải 1.5',
  );
  const json = await page.evaluate(() => window.__geoDraw.projectToJson());
  const parsed = JSON.parse(json);
  ok(parsed.fontScale === 1.5, `file lưu phải chứa fontScale=1.5, nhận ${parsed.fontScale}`);
  await page.evaluate((text) => window.__geoDraw.loadFromText(text, 'roundtrip'), json);
  await page.waitForTimeout(300);
  ok(
    (await page.evaluate(() => window.__geoDraw.fontScale())) === 1.5,
    'load lại file phải khôi phục fontScale 1.5',
  );
  ok((await fontOf('point')) === 19, `nhãn điểm sau load giữ 19 (13→16→19 qua 2 bước), nhận ${await fontOf('point')}`);
  await page.evaluate(() => {
    window.__gd9.pointAfterLoad = window.__geoDraw.factory.createFreePoint(-6, -6).id;
  });
  await page.waitForTimeout(150);
  ok(
    (await fontOf('pointAfterLoad')) === 20,
    `điểm tạo sau load phải 20, nhận ${await fontOf('pointAfterLoad')}`,
  );
  console.log('[scale] save/load + default sau load OK');

  // ── 7. File CŨ không có fontScale: mở được, scale=1, chữ đã bake giữ nguyên ─
  delete parsed.fontScale;
  await page.evaluate(
    (text) => window.__geoDraw.loadFromText(text, 'file-cu'),
    JSON.stringify(parsed),
  );
  await page.waitForTimeout(300);
  ok(
    (await page.evaluate(() => window.__geoDraw.fontScale())) === 1,
    'file cũ phải mở với scale = 1',
  );
  ok((await fontOf('point')) === 19, `chữ đã bake giữ nguyên 19, nhận ${await fontOf('point')}`);
  await page.evaluate(() => {
    window.__gd9.pointOldFile = window.__geoDraw.factory.createFreePoint(-7, 6).id;
  });
  await page.waitForTimeout(150);
  ok(
    (await fontOf('pointOldFile')) === 13,
    `điểm mới trên file cũ phải 13 (scale 1), nhận ${await fontOf('pointOldFile')}`,
  );
  console.log('[scale] backward-compat file cũ OK');
  await page.screenshot({ path: 'docs/e2e-gd9-scale.png' });

  // ── 8. KÉO NHÃN ĐIỂM — dọn sạch để không chồng lấn ──────────────────────────
  await page.evaluate(() => {
    const f = window.__geoDraw.factory;
    for (const m of [...f.getAllManaged()]) f.remove(m.element);
  });
  await page.locator('#toolGroup .tool-btn[title*="Chọn"]').first().click();
  await page.waitForTimeout(200);

  // Điểm P tại vị trí màn hình biết trước
  const pRelX = Math.round(box.width * 0.35);
  const pRelY = Math.round(box.height * 0.4);
  await page.evaluate(
    ({ x, y }) => {
      const w = window.__geoDraw.screenToWorld(x, y);
      window.__pPos = { ...w };
      window.__pid = window.__geoDraw.factory.createFreePoint(w.x, w.y).id;
    },
    { x: pRelX, y: pRelY },
  );
  await page.waitForTimeout(250);

  // bbox nhãn P (client coords) + điểm giữa-phải của glyph (xa anchor)
  const labelBox1 = await page.evaluate(() => {
    const el = window.__geoDraw.factory.getElementById(window.__pid);
    const r = el.label.rendNode.getBoundingClientRect();
    return { x: r.left, y: r.top, w: r.width, h: r.height };
  });
  const grabX = Math.round(labelBox1.x + labelBox1.w * 0.75);
  const grabY = Math.round(labelBox1.y + labelBox1.h / 2);

  // Vùng bấm phải là NHÃN chứ không phải điểm cha (SmartPicker không thấy gì)
  const grabWorld = await page.evaluate(
    ({ x, y }) => window.__geoDraw.screenToWorld(x - Math.round(0), y),
    { x: grabX, y: grabY },
  );
  const grabPick = await page.evaluate(({ x, y }) => window.__geoDraw.pickAt(x, y).target, grabWorld);
  ok(grabPick === 'none', `vùng bấm nhãn phải ngoài tầm pick điểm cha, pick=${grabPick}`);

  // Chọn sẵn 1 đối tượng khác (điểm Q) — bấm nhãn KHÔNG được deselect
  await page.evaluate(() => {
    const f = window.__geoDraw.factory;
    const q = f.createFreePoint(window.__pPos.x + 3, window.__pPos.y - 2);
    window.__geoDraw.selection.set([q]);
    window.__qname = q.name;
  });
  await page.waitForTimeout(200);

  const bbBeforeDrag = await page.evaluate(() =>
    window.__geoDraw.board.jxgBoard.getBoundingBox(),
  );
  const posBefore = await page.evaluate(() => {
    const el = window.__geoDraw.factory.getElementById(window.__pid);
    return { x: el.X(), y: el.Y() };
  });

  await page.mouse.move(grabX, grabY);
  await page.waitForTimeout(100);
  await page.mouse.down();
  const dxPx = 42;
  const dyPx = -30;
  for (let i = 1; i <= 6; i++) {
    await page.mouse.move(grabX + (dxPx * i) / 6, grabY + (dyPx * i) / 6);
    await page.waitForTimeout(16);
  }
  await page.mouse.up();
  await page.waitForTimeout(250);

  const labelBox2 = await page.evaluate(() => {
    const el = window.__geoDraw.factory.getElementById(window.__pid);
    const r = el.label.rendNode.getBoundingClientRect();
    return { x: r.left, y: r.top, w: r.width, h: r.height };
  });
  const movedLabelX = labelBox2.x + labelBox2.w * 0.25 - (grabX - labelBox1.w * 0.75);
  const movedLabelY = labelBox2.y + labelBox2.h / 2 - grabY;
  console.log(
    `[label] nhãn dời Δ=(${movedLabelX.toFixed(1)}, ${movedLabelY.toFixed(1)}) kỳ vọng≈(${dxPx}, ${dyPx})`,
  );
  ok(Math.abs(movedLabelX - dxPx) < 5, `nhãn không dời đúng theo chuột (X): ${movedLabelX}`);
  ok(Math.abs(movedLabelY - dyPx) < 5, `nhãn không dời đúng theo chuột (Y): ${movedLabelY}`);

  // ĐIỂM GỐC đứng tuyệt đối
  const posAfter = await page.evaluate(() => {
    const el = window.__geoDraw.factory.getElementById(window.__pid);
    return { x: el.X(), y: el.Y() };
  });
  ok(
    Math.abs(posAfter.x - posBefore.x) < 1e-9 && Math.abs(posAfter.y - posBefore.y) < 1e-9,
    `kéo nhãn làm điểm cha di chuyển: (${posBefore.x},${posBefore.y}) → (${posAfter.x},${posAfter.y})`,
  );

  // Khung nhìn không dịch (không kích hoạt pan) + selection giữ nguyên
  const bbAfterDrag = await page.evaluate(() =>
    window.__geoDraw.board.jxgBoard.getBoundingBox(),
  );
  ok(
    Math.abs(bbAfterDrag[0] - bbBeforeDrag[0]) < 1e-9 &&
      Math.abs(bbAfterDrag[1] - bbBeforeDrag[1]) < 1e-9,
    'kéo nhãn làm dịch khung nhìn (bị hiểu nhầm thành pan)',
  );
  const selName = await page.evaluate(() => {
    const sel = window.__geoDraw.selection.elements;
    return sel.length === 1 ? sel[0].name : null;
  });
  ok(selName === (await page.evaluate(() => window.__qname)), 'bấm vào nhãn làm mất selection');

  // Nhãn giữ vị trí kéo sau zoom: khoảng cách MÀN HÌNH giữa tâm điểm và tâm
  // nhãn là hằng số px (offset cố định) — bất biến trước/sau zoom.
  const readGap = () =>
    page.evaluate(() => {
      const el = window.__geoDraw.factory.getElementById(window.__pid);
      const pr = el.rendNode.getBoundingClientRect();
      const lr = el.label.rendNode.getBoundingClientRect();
      return {
        dx: lr.left + lr.width / 2 - (pr.left + pr.width / 2),
        dy: lr.top + lr.height / 2 - (pr.top + pr.height / 2),
      };
    });
  const gapBefore = await readGap();
  await page.mouse.wheel(0, -120);
  await page.waitForTimeout(250);
  const gapAfter = await readGap();
  ok(
    Math.abs(gapAfter.dx - gapBefore.dx) < 4 && Math.abs(gapAfter.dy - gapBefore.dy) < 4,
    `zoom làm mất vị trí nhãn đã kéo: gap (${gapAfter.dx.toFixed(1)}, ${gapAfter.dy.toFixed(1)}) ≠ (${gapBefore.dx.toFixed(1)}, ${gapBefore.dy.toFixed(1)})`,
  );

  // ── 9. Regression: pan vùng trống vẫn hoạt động khi có nhãn trên canvas ────
  await page.evaluate(() => window.__geoDraw.board.zoomFit());
  await page.waitForTimeout(200);
  const emptyRelX = Math.round(box.width * 0.72);
  const emptyRelY = Math.round(box.height * 0.72);
  const emptyAbsX = box.x + emptyRelX;
  const emptyAbsY = box.y + emptyRelY;
  await page.mouse.move(emptyAbsX, emptyAbsY);
  await page.waitForTimeout(120);
  const bbPanBefore = await page.evaluate(() =>
    window.__geoDraw.board.jxgBoard.getBoundingBox(),
  );
  await page.mouse.down();
  for (let i = 1; i <= 6; i++) {
    await page.mouse.move(emptyAbsX + i * 12, emptyAbsY - i * 8);
    await page.waitForTimeout(16);
  }
  await page.mouse.up();
  await page.waitForTimeout(200);
  const bbPanAfter = await page.evaluate(() =>
    window.__geoDraw.board.jxgBoard.getBoundingBox(),
  );
  const panDelta =
    Math.abs(bbPanAfter[0] - bbPanBefore[0]) + Math.abs(bbPanAfter[1] - bbPanBefore[1]);
  ok(panDelta > 0.01, `pan vùng trống bị hỏng sau thêm guard nhãn, Δ=${panDelta}`);

  await page.screenshot({ path: 'docs/e2e-gd9-label.png' });
  await browser.close();

  if (errors.length) {
    console.error('\nE2E GĐ9 FAIL:');
    for (const e of errors) console.error(' ✗ ' + e);
    process.exit(1);
  }
  console.log('\nE2E GĐ9 PASS ✔');
};

run().catch((e) => {
  console.error(e);
  process.exit(1);
});

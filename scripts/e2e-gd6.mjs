// GĐ6 e2e: (1) bộ icon SVG kiểu GeoGebra cho 19 tool + panel đối tượng;
// (2) zoom bằng lăn chuột tại con trỏ — % cập nhật, trang không cuộn,
// điểm-dưới-con-trỏ giữ nguyên, Ctrl+wheel (pinch trackpad) hoạt động.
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

  // ── 1. Toolbar: đủ nút (GĐ12 thêm Bút vẽ → 20), mỗi nút chứa SVG, không còn glyph Font Awesome
  const tools = await page.evaluate(() =>
    [...document.querySelectorAll('#toolGroup .tool-btn')].map((b) => ({
      tool: b.dataset.tool,
      hasSvg: !!b.querySelector('svg'),
      hasFa: !!b.querySelector('i.fas'),
      title: b.title,
    })),
  );
  console.log(`[icons] ${tools.length} tool-btn, SVG: ${tools.filter((t) => t.hasSvg).length}, FA còn lại: ${tools.filter((t) => t.hasFa).length}`);
  ok(tools.length === 20, `kỳ vọng 20 tool-btn, nhận ${tools.length}`);
  ok(tools.every((t) => t.hasSvg), 'có tool-btn thiếu icon SVG');
  ok(tools.every((t) => !t.hasFa), 'vẫn còn <i class="fas"> trong toolbar');

  // Icon không trùng nhau giữa các tool (nguyên nhân cũ: FA trùng glyph)
  const dupIcons = await page.evaluate(() => {
    const seen = new Map();
    const dups = [];
    for (const b of document.querySelectorAll('#toolGroup .tool-btn')) {
      const key = b.querySelector('svg')?.innerHTML;
      if (!key) continue;
      if (seen.has(key)) dups.push(`${seen.get(key)} ↔ ${b.dataset.tool}`);
      else seen.set(key, b.dataset.tool);
    }
    return dups;
  });
  ok(dupIcons.length === 0, `icon trùng nhau: ${dupIcons.join(', ')}`);

  // ── 2. Panel Đối tượng dùng SVG đồng bộ sau khi tạo vài đối tượng
  await page.evaluate(() => {
    const f = window.__geoDraw.factory;
    f.createSegment(f.createFreePoint(1, 1), f.createFreePoint(5, 4));
    f.createCircleCenterPoint(f.createFreePoint(-3, -2), f.createFreePoint(-1, -2));
  });
  await page.waitForTimeout(250);
  const rows = await page.evaluate(() =>
    [...document.querySelectorAll('.object-row .object-icon')].map((s) => ({
      hasSvg: !!s.querySelector('svg'),
    })),
  );
  console.log(`[icons] object-row icons: ${rows.length}, có SVG: ${rows.filter((r) => r.hasSvg).length}`);
  ok(rows.length >= 3, `kỳ vọng ≥3 hàng đối tượng, nhận ${rows.length}`);
  ok(rows.every((r) => r.hasSvg), 'có hàng object-list chưa dùng icon SVG');

  // ── 3. Zoom bằng lăn chuột tại con trỏ
  const box = await page.locator('#jxgbox').boundingBox();
  const cx = box.x + box.width * 0.6;
  const cy = box.y + box.height * 0.45;

  // Hover trước để JSXGraph cập nhật cache offset canvas (như user thật),
  // mọi phép đo tọa độ phía dưới dùng cùng một transform nhất quán.
  await page.mouse.move(cx, cy);
  await page.waitForTimeout(120);

  const factorBefore = await page.evaluate(() => window.__geoDraw.boardZoom());
  // Điểm-dưới-con-trỏ trước khi zoom (tọa độ thế giới).
  // LƯU Ý: screenToWorld nhận px TƯƠNG ĐỐI trong #jxgbox, không phải tuyệt đối.
  const relX = box.width * 0.6;
  const relY = box.height * 0.45;
  const worldBefore = await page.evaluate(
    ({ x, y }) => window.__geoDraw.screenToWorld(x, y),
    { x: relX, y: relY },
  );

  const scrollBefore = await page.evaluate(() => window.scrollY);
  await page.mouse.wheel(0, -120); // lăn lên → phóng to
  await page.waitForTimeout(200);

  const factorAfterIn = await page.evaluate(() => window.__geoDraw.boardZoom());
  const zoomLabel = await page.locator('#zoomLevel').textContent();
  console.log(`[zoom] ${factorBefore.toFixed(3)} → lăn lên → ${factorAfterIn.toFixed(3)} | label=${zoomLabel.trim()}`);
  ok(factorAfterIn > factorBefore * 1.05, `lăn lên phải phóng to: ${factorBefore} → ${factorAfterIn}`);
  ok(zoomLabel.trim() !== `${Math.round(factorBefore * 100)}%`, '% zoom không cập nhật sau scroll');
  ok((await page.evaluate(() => window.scrollY)) === scrollBefore, 'trang bị cuộn theo wheel');

  // Bất biến điểm-dưới-con-trỏ: tọa độ thế giới tại (cx,cy) gần như không đổi
  const worldAfter = await page.evaluate(({ x, y }) => window.__geoDraw.screenToWorld(x, y), {
    x: relX,
    y: relY,
  });
  const span = await page.evaluate(() => window.__geoDraw.viewSpan());
  const drift = Math.hypot(worldAfter.x - worldBefore.x, worldAfter.y - worldBefore.y);
  console.log(`[zoom] drift điểm-dưới-con-trỏ = ${drift.toExponential(2)} (span ${span.toFixed(2)})`);
  ok(drift < span * 0.02, `zoom phải giữ điểm dưới con trỏ, drift=${drift} > 2% span`);

  // Lăn xuống → thu nhỏ
  await page.mouse.wheel(0, 120);
  await page.waitForTimeout(200);
  const factorAfterOut = await page.evaluate(() => window.__geoDraw.boardZoom());
  ok(factorAfterOut < factorAfterIn * 0.95, `lăn xuống phải thu nhỏ: ${factorAfterIn} → ${factorAfterOut}`);

  // Ctrl+wheel (pinch trackpad) cũng zoom
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, -120);
  await page.keyboard.up('Control');
  await page.waitForTimeout(200);
  const factorAfterCtrl = await page.evaluate(() => window.__geoDraw.boardZoom());
  ok(factorAfterCtrl > factorAfterOut * 1.05, `Ctrl+wheel phải zoom: ${factorAfterOut} → ${factorAfterCtrl}`);

  // Nút ±/Fit vẫn hoạt động và cập nhật %
  await page.click('#zoomFit');
  await page.waitForTimeout(150);
  const labelFit = await page.locator('#zoomLevel').textContent();
  await page.click('#zoomIn');
  await page.waitForTimeout(150);
  const labelIn = await page.locator('#zoomLevel').textContent();
  console.log(`[zoom] Fit→${labelFit.trim()}, +→${labelIn.trim()}`);
  ok(labelIn.trim() !== labelFit.trim(), 'nút zoom+ không cập nhật %');

  // Vẽ được bình thường sau nhiều lần zoom (tool Điểm click canvas)
  await page.locator('#toolGroup .tool-btn[title*="Điểm"]').first().click();
  await page.mouse.click(box.x + box.width * 0.3, box.y + box.height * 0.3);
  await page.waitForTimeout(200);
  const countText = await page.locator('#objectCount').textContent();
  console.log(`[zoom] sau khi vẽ thêm điểm: ${countText.trim()}`);
  ok(parseInt(countText, 10) >= 4, 'không vẽ được điểm sau khi zoom');

  await page.screenshot({ path: 'docs/e2e-gd6.png', fullPage: false });
  await browser.close();

  if (errors.length) {
    console.error('\nE2E GĐ6 FAIL:');
    for (const e of errors) console.error(' ✗ ' + e);
    process.exit(1);
  }
  console.log('\nE2E GĐ6 PASS ✔');
};

run().catch((e) => {
  console.error(e);
  process.exit(1);
});

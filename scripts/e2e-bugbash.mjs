// GĐ5-B3: bug-bash desktop — tự động hóa các nhánh/chưa-covered của 6 e2e khác:
// tiếp tuyến suy biến, rename trùng, duplicate không khả dụng, zoom cực trị,
// resize giữa chừng, xóa-all confirm/cancel, Esc/Enter giữa tool nhiều bước,
// hình rỗng (save/TikZ placeholder/zoomFit).
import { chromium } from 'playwright';

const BASE = process.env.BASE_URL ?? 'http://localhost:4173/';
const errors = [];
let page;

const clickCanvas = async (xFrac, yFrac) => {
  const box = await page.locator('#jxgbox').boundingBox();
  await page.mouse.click(box.x + box.width * xFrac, box.y + box.height * yFrac);
};
const useTool = async (keyword) => {
  await page.locator(`#toolGroup .tool-btn[title*="${keyword}"]`).first().click();
};
const count = async () => parseInt(await page.locator('#objectCount').textContent(), 10);
const status = async () => (await page.locator('#statusMessage').textContent()).trim();
const waitForCount = async (expected, label) => {
  await page.waitForTimeout(120);
  const c = await count();
  if (c !== expected)
    errors.push(`${label}: kỳ vọng ${expected} đối tượng, nhận ${c}`);
  return c;
};
const clickPointByName = async (name) => {
  const [sx, sy] = await page.evaluate((n) => {
    const m = window.__geoDraw.factory.getAllManaged().find((x) => x.element.name === n);
    return m ? m.element.coords.scrCoords.slice(1) : null;
  }, name);
  if (!sx && !sy) {
    errors.push(`Không tìm thấy điểm ${name} để click`);
    return;
  }
  const box = await page.locator('#jxgbox').boundingBox();
  await page.mouse.click(box.x + sx, box.y + sy);
};

const run = async () => {
  const browser = await chromium.launch();
  page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`console: ${msg.text()}`);
  });
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForSelector('#jxgbox svg');
  await page.waitForTimeout(400);

  // ===== Phase 1: hình rỗng =====
  await page.click('#saveBtn');
  let st = await status();
  if (!st.includes('Chưa có gì để lưu')) errors.push(`[rỗng] save kỳ vọng cảnh báo, nhận "${st}"`);

  const tikzEmpty = await page.locator('#tikzCode').textContent();
  if (!tikzEmpty.includes('Vẽ hình')) errors.push(`[rỗng] TikZ placeholder thiếu: "${tikzEmpty}"`);

  await page.click('#zoomFit'); // fit trên hình rỗng — chỉ cần không crash
  await page.waitForTimeout(150);

  // ===== Phase 2: zoom cực trị rồi Fit =====
  for (let i = 0; i < 25; i++) await page.click('#zoomIn', { delay: 10 });
  for (let i = 0; i < 30; i++) await page.click('#zoomOut', { delay: 10 });
  await page.click('#zoomFit');
  await page.waitForTimeout(200);
  const zoomTxt = await page.locator('#zoomLevel').textContent();
  console.log(`[zoom] sau cực trị + Fit: ${zoomTxt}`);

  // ===== Phase 3: dựng hình nhỏ + các probe =====
  await useTool('Đường tròn (tâm–điểm)');
  await clickCanvas(0.25, 0.55);
  await clickCanvas(0.4, 0.55);
  await waitForCount(3, '[tròn tâm-điểm]');

  await useTool('Đoạn thẳng');
  await clickCanvas(0.7, 0.3);
  await clickCanvas(0.8, 0.6);
  await waitForCount(6, '[đoạn mới]');

  // Rename trùng tên: A đã có, thử đổi điểm khác thành "A"
  const renameOk = await page.evaluate(() => {
    const f = window.__geoDraw.factory;
    const src = f.getAllManaged().find((m) => m.element.name !== 'A' && m.record.elType === 'point');
    return f.renameElement(src.element, 'A');
  });
  if (renameOk !== false) errors.push('[rename] trùng tên vẫn trả về true (phải bị chặn)');

  // Duplicate đoạn thẳng → không nhân bản được
  await page.evaluate(() => {
    const f = window.__geoDraw.factory;
    const seg = f.getAllManaged().find((m) => m.record.elType === 'segment');
    window.__geoDraw.selection.set([seg.element]);
  });
  await page.keyboard.press('Control+d');
  st = await status();
  if (!st.includes('Chỉ nhân bản được')) errors.push(`[duplicate] kỳ vọng thông báo giới hạn, nhận "${st}"`);
  await page.keyboard.press('Escape');

  // Tiếp tuyến suy biến — điểm TRONG vòng qua tool
  await useTool('Tiếp tuyến');
  await clickCanvas(0.1, 0.55); // viền TRÁI của đường tròn (tâm 0.25, bán kính 0.15 ngang)
  await clickCanvas(0.28, 0.56); // điểm gần tâm → trong vòng
  st = await status();
  if (!st.includes('không có tiếp tuyến'))
    errors.push(`[tiếp-tuyến-trong] kỳ vọng lỗi thân thiện, nhận "${st}"`);
  await waitForCount(7, '[tiếp-tuyến-trong] (thêm đúng 1 điểm trong, 0 tiếp tuyến)');

  // Probe factory: trong vòng → error; TRÊN vòng (glider) → đúng 1 tiếp tuyến
  const tangentProbe = await page.evaluate(() => {
    const f = window.__geoDraw.factory;
    const circ = f.getAllManaged().find((m) => m.record.elType === 'circle').element;
    const inside = f.getAllManaged().find(
      (m) => m.record.elType === 'point' &&
        Math.hypot(m.element.X() - circ.center.X(), m.element.Y() - circ.center.Y()) < circ.Radius(),
    ).element;
    const errRes = f.createTangents(circ, inside);
    const g = f.createGlider(circ.center.X() + circ.Radius(), circ.center.Y(), circ);
    const okRes = f.createTangents(circ, g);
    return {
      hasError: 'error' in errRes,
      onCircleCount: Array.isArray(okRes) ? okRes.length : -1,
    };
  });
  if (!tangentProbe.hasError) errors.push('[probe] createTangents điểm trong không báo lỗi');
  if (tangentProbe.onCircleCount !== 1)
    errors.push(`[probe] tiếp tuyến điểm TRÊN vòng kỳ vọng 1, nhận ${tangentProbe.onCircleCount}`);
  await waitForCount(9, '[probe glider+tiếp tuyến trên vòng]');

  // ===== Phase 4: Esc hủy đa giác giữa chừng, Enter đóng đa giác =====
  await useTool('Đa giác');
  for (const n of ['A', 'B']) {
    // dùng điểm thật nếu có tên, fallback click vùng trống
    await clickPointByName(n);
  }
  await page.keyboard.press('Escape');
  await waitForCount(9, '[Esc giữa đa giác] (hủy sạch)');
  st = await status();
  console.log(`[esc] status sau hủy: "${st}"`);

  for (const n of ['A', 'B']) await clickPointByName(n);
  await clickCanvas(0.6, 0.75);
  await page.keyboard.press('Enter');
  // 9 cũ + 1 điểm đỉnh thứ 3 mới + 1 đa giác
  await waitForCount(11, '[Enter đóng đa giác]');

  // ===== Phase 5: context menu + xóa tất cả cancel/confirm =====
  const box = await page.locator('#jxgbox').boundingBox();
  await page.mouse.click(box.x + box.width * 0.15, box.y + box.height * 0.15, { button: 'right' });
  await page.waitForSelector('.context-menu', { timeout: 2000 });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  const menuHidden = await page.locator('.context-menu').isHidden();
  if (!menuHidden) errors.push('[context-menu] Esc không đóng menu');

  page.once('dialog', (d) => d.dismiss());
  await page.mouse.click(box.x + box.width * 0.15, box.y + box.height * 0.15, { button: 'right' });
  await page.locator('.context-menu-item', { hasText: 'Xóa tất cả' }).click();
  await page.waitForTimeout(200);
  await waitForCount(11, '[xóa-all cancel] giữ nguyên');

  page.once('dialog', (d) => d.accept());
  await page.mouse.click(box.x + box.width * 0.15, box.y + box.height * 0.15, { button: 'right' });
  await page.locator('.context-menu-item', { hasText: 'Xóa tất cả' }).click();
  await waitForCount(0, '[xóa-all confirm] về rỗng');

  await page.waitForTimeout(450); // debounce TikZ 200ms
  const tikzAfterClear = await page.locator('#tikzCode').textContent();
  if (!tikzAfterClear.includes('Vẽ hình'))
    errors.push(`[tikz] sau xóa hết phải placeholder, nhận "${tikzAfterClear.slice(0, 40)}…"`);

  // ===== Phase 6: resize cửa sổ giữa chừng rồi vẽ tiếp =====
  await page.setViewportSize({ width: 900, height: 700 });
  await page.waitForTimeout(350);
  await useTool('Điểm');
  await clickCanvas(0.4, 0.4);
  await clickCanvas(0.6, 0.4);
  await waitForCount(2, '[resize 900×700] vẽ tiếp được');

  await page.setViewportSize({ width: 1600, height: 900 });
  await page.waitForTimeout(350);
  await clickCanvas(0.5, 0.6);
  await waitForCount(3, '[resize 1600×900] vẽ tiếp được');

  await browser.close();

  if (errors.length > 0) {
    console.error('\nLỖI PHÁT HIỆN:');
    for (const e of [...new Set(errors)]) console.error(' -', e);
    process.exit(1);
  }
  console.log('\nBUGBASH PASSED — các nhánh suy biến/edge đều xử lý đúng');
};

run().catch((e) => {
  console.error('BUGBASH FAILED:', e.message);
  process.exit(1);
});

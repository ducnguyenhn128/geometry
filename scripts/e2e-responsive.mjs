// GĐ5-B2: e2e responsive — viewport nhỏ (375×667) sidebar overlay + vẽ được;
// viewport desktop (1280×800) layout tĩnh như cũ.
import { chromium } from 'playwright';

const BASE = process.env.BASE_URL ?? 'http://localhost:4173/';

const errors = [];
const clickCanvas = async (page, xFrac, yFrac) => {
  const box = await page.locator('#jxgbox').boundingBox();
  await page.mouse.click(box.x + box.width * xFrac, box.y + box.height * yFrac);
};
const useTool = async (page, keyword) => {
  await page.locator(`#toolGroup .tool-btn[title*="${keyword}"]`).first().click();
};

const run = async () => {
  const browser = await chromium.launch();

  // ================= Mobile 375×667 =================
  const mobile = await browser.newPage({ viewport: { width: 375, height: 667 }, hasTouch: true });
  mobile.on('pageerror', (err) => errors.push(`[mobile] pageerror: ${err.message}`));
  mobile.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`[mobile] console: ${msg.text()}`);
  });
  await mobile.goto(BASE, { waitUntil: 'networkidle' });
  await mobile.waitForSelector('#jxgbox svg');
  await mobile.waitForTimeout(300);

  // 1. Sidebar ẨN ban đầu (đã trượt ra ngoài màn hình)
  const initialLeft = await mobile.evaluate(() => {
    const rect = document.querySelector('.sidebar-left').getBoundingClientRect();
    return { left: rect.left, visibility: getComputedStyle(document.querySelector('.sidebar-left')).visibility };
  });
  console.log(
    `[mobile] sidebar-left ban đầu: left=${initialLeft.left.toFixed(0)}px, visibility=${initialLeft.visibility}`,
  );
  if (initialLeft.left > -10 && initialLeft.visibility !== 'hidden')
    errors.push('[mobile] sidebar-left ban đầu chưa ẩn ngoài màn hình');

  // 2. Nút toggle hiện ở mobile; bấm mở panel trái
  const toggleVisible = await mobile.locator('#toggleLeftPanel').isVisible();
  if (!toggleVisible) errors.push('[mobile] nút toggleLeftPanel không hiển thị ở 375px');
  await mobile.click('#toggleLeftPanel');
  await mobile.waitForTimeout(350); // chờ transition 200ms
  const openState = await mobile.evaluate(() => ({
    rect: document.querySelector('.sidebar-left').getBoundingClientRect().toJSON(),
    bodyOpen: document.body.classList.contains('panel-left-open'),
  }));
  console.log(
    `[mobile] sau toggle: bodyOpen=${openState.bodyOpen}, left=${openState.rect.left.toFixed(0)}px`,
  );
  if (!openState.bodyOpen) errors.push('[mobile] body thiếu class panel-left-open sau khi toggle');
  if (openState.rect.left > 5)
    errors.push(`[mobile] sidebar-left không trượt vào: left=${openState.rect.left}`);

  // Panel nội dung vẫn thao tác được (object-list tồn tại trong overlay)
  const panelVisible = await mobile.locator('#objectListPanel').isVisible();
  if (!panelVisible) errors.push('[mobile] object list trong overlay không thấy sau khi mở');

  // 3. Esc đóng panel
  await mobile.keyboard.press('Escape');
  await mobile.waitForTimeout(300);
  const escClosed = await mobile.evaluate(
    () => !document.body.classList.contains('panel-left-open'),
  );
  if (!escClosed) errors.push('[mobile] Esc không đóng panel trái');

  // Click ngoài (canvas, vùng KHÔNG bị panel phủ) đóng panel phải sau khi mở
  await mobile.click('#toggleRightPanel');
  await mobile.waitForTimeout(250);
  await clickCanvas(mobile, 0.12, 0.4); // panel phải phủ ~300px bên phải
  await mobile.waitForTimeout(250);
  const rightClosed = await mobile.evaluate(
    () => !document.body.classList.contains('panel-right-open'),
  );
  if (!rightClosed) errors.push('[mobile] click ngoài canvas không đóng panel phải');

  // 4. Vẽ đơn giản ở viewport nhỏ vẫn pass: 2 điểm + đoạn nối
  await useTool(mobile, 'Điểm');
  for (const [x, y] of [[0.35, 0.35], [0.65, 0.6]]) {
    await clickCanvas(mobile, x, y);
    await mobile.waitForTimeout(80);
  }
  await useTool(mobile, 'Đoạn thẳng');
  await clickCanvas(mobile, 0.35, 0.35);
  await clickCanvas(mobile, 0.65, 0.6);
  await mobile.waitForTimeout(150);
  const statusMsg = await mobile.locator('#statusMessage').textContent();
  const countText = await mobile.locator('#objectCount').textContent();
  console.log(
    `[mobile] sau khi vẽ 2 điểm + đoạn: ${countText.trim()} — status: "${statusMsg.trim()}"`,
  );
  if (!countText.includes('3')) errors.push(`[mobile] kỳ vọng 3 đối tượng, nhận ${countText}`);

  // 5. dvh áp dụng (fallback vh nếu trình duyệt cũ — chỉ cần một trong hai)
  const bodyHeight = await mobile.evaluate(() => getComputedStyle(document.body).height);
  if (!/^\d+(?:\.\d+)?px$/.test(bodyHeight)) errors.push(`[mobile] body height lạ: ${bodyHeight}`);

  // 6. Header không tràn ngang (không scroll ngang trang)
  const overflowX = await mobile.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  if (overflowX > 2)
    errors.push(`[mobile] trang bị tràn ngang ${overflowX}px ở viewport 375px`);
  await mobile.screenshot({ path: 'docs/e2e-responsive-mobile.png' });
  await mobile.close();

  // ================= Desktop 1280×800 =================
  const desktop = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  desktop.on('pageerror', (err) => errors.push(`[desktop] pageerror: ${err.message}`));
  await desktop.goto(BASE, { waitUntil: 'networkidle' });
  await desktop.waitForSelector('#jxgbox svg');
  await desktop.waitForTimeout(300);

  const desk = await desktop.evaluate(() => {
    const csOf = (sel) => getComputedStyle(document.querySelector(sel));
    return {
      sidebarPos: csOf('.sidebar-left').position,
      sidebarWidth: csOf('.sidebar-left').width,
      toggleDisplay: csOf('#toggleLeftPanel').display,
      hideSmDisplay: csOf('.status-bar .hide-sm').display,
    };
  });
  console.log(
    `[desktop] sidebar position=${desk.sidebarPos}, width=${desk.sidebarWidth}, toggle display=${desk.toggleDisplay}`,
  );
  if (desk.sidebarPos === 'absolute')
    errors.push('[desktop] sidebar không được ở dạng overlay ở 1280×800');
  if (desk.sidebarWidth !== '280px')
    errors.push(`[desktop] width sidebar mong đợi 280px, nhận ${desk.sidebarWidth}`);
  if (desk.toggleDisplay !== 'none')
    errors.push('[desktop] nút toggle phải ẩn ở desktop');
  if (desk.hideSmDisplay === 'none')
    errors.push('[desktop] phần "hide-sm" của status bar không được ẩn ở desktop');

  await desktop.screenshot({ path: 'docs/e2e-responsive-desktop.png' });
  await desktop.close();
  await browser.close();

  if (errors.length > 0) {
    console.error('\nLỖI PHÁT HIỆN:');
    for (const e of [...new Set(errors)]) console.error(' -', e);
    process.exit(1);
  }
  console.log('\nE2E RESPONSIVE PASSED — mobile overlay + vẽ OK, desktop giữ nguyên');
};

run().catch((e) => {
  console.error('E2E RESPONSIVE FAILED:', e.message);
  process.exit(1);
});

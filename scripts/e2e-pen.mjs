import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';

const BASE = process.env.BASE_URL ?? 'http://localhost:4173/';

const errors = [];
const ok = (cond, msg) => {
  if (!cond) errors.push(msg);
};

const strokeCount = (page) =>
  page.evaluate(
    () =>
      window.__geoDraw.factory.getAllManaged().filter((m) => m.record.elType === 'stroke')
        .length,
  );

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

  // --- 1. Chọn tool Bút vẽ (phím tắt w), kéo chuột thành 1 nét ---
  await page.keyboard.press('w');
  await page.waitForTimeout(150);
  const penBtn = page.locator('#toolGroup .tool-btn[title*="Bút vẽ"]');
  ok(await penBtn.isVisible(), 'Không thấy nút tool Bút vẽ trên toolbar');
  ok(
    await penBtn.evaluate((el) => el.classList.contains('active')),
    'Phím tắt w chưa kích hoạt tool Bút vẽ',
  );

  // Lưu ý tọa độ phải nằm TRONG #jxgbox (rect ~280,60 → 1000,688)
  await page.mouse.move(400, 250);
  await page.mouse.down();
  await page.mouse.move(540, 340, { steps: 12 });
  await page.mouse.move(650, 280, { steps: 10 });
  await page.mouse.up();
  await page.waitForTimeout(250);

  let count = await strokeCount(page);
  ok(count === 1, `Kéo 1 nét phải tạo đúng 1 stroke, có ${count}`);
  const strokeInfo = await page.evaluate(() => {
    const m = window.__geoDraw.factory
      .getAllManaged()
      .find((x) => x.record.elType === 'stroke');
    window.__testStrokeUid = m.uid;
    return {
      uid: m.uid,
      pts: m.record.params.pts,
      ops: window.__geoDraw.history.serializeOps().length,
      lastOp: window.__geoDraw.history.lastOp?.type,
    };
  });
  ok(
    Array.isArray(strokeInfo.pts) && strokeInfo.pts.length >= 4,
    `record.pts phải ≥2 điểm (≥4 số), có ${JSON.stringify(strokeInfo.pts?.length)}`,
  );
  ok(
    strokeInfo.pts.length % 2 === 0,
    'record.pts phải là mảng phẳng chẵn [x0,y0,x1,y1,…]',
  );
  ok(strokeInfo.lastOp === 'create', `op cuối phải là create, nhận ${strokeInfo.lastOp}`);
  ok(strokeInfo.ops === 1, `1 nét = đúng 1 op create, có ${strokeInfo.ops}`);
  console.log('Kéo chuột tạo nét tự do: record stroke + 1 op create OK');

  // --- 2. Click thường (không kéo) KHÔNG tạo nét rác ---
  await page.mouse.click(560, 450);
  await page.waitForTimeout(200);
  count = await strokeCount(page);
  ok(count === 1, `Click nhầm không được tạo nét, đang có ${count}`);
  console.log('Click không kéo không tạo nét OK');

  // --- 3. Esc giữa chừng hủy nét đang kéo ---
  await page.mouse.move(380, 480);
  await page.mouse.down();
  await page.mouse.move(520, 520, { steps: 8 });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(100);
  await page.mouse.up();
  await page.waitForTimeout(200);
  count = await strokeCount(page);
  ok(count === 1, `Esc giữa chừng phải hủy nét, vẫn có ${count}`);
  console.log('Esc hủy nét đang vẽ OK');

  // --- 4. Undo/redo nét ---
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(250);
  count = await strokeCount(page);
  ok(count === 0, `Undo phải xóa nét, còn ${count}`);
  await page.keyboard.press('Control+y');
  await page.waitForTimeout(250);
  count = await strokeCount(page);
  ok(count === 1, `Redo phải trả lại nét, có ${count}`);
  const ptsAfterRedo = await page.evaluate(
    () =>
      window.__geoDraw.factory.getAllManaged().find((m) => m.record.elType === 'stroke')
        ?.record.params.pts,
  );
  ok(
    JSON.stringify(ptsAfterRedo) === JSON.stringify(strokeInfo.pts),
    'Replay nét sau redo lệch điểm',
  );
  console.log('Undo/redo nét tự do OK');

  // --- 5. Select + đổi độ đậm/màu qua panel thuộc tính ---
  await page.evaluate((uid) => {
    const f = window.__geoDraw.factory;
    window.__geoDraw.selection.set([f.getElementById(uid)]);
  }, strokeInfo.uid);
  await page.waitForTimeout(200);
  const widthRow = page.locator('.prop-row:has(label:text-is("Độ rộng nét"))');
  ok(await widthRow.isVisible(), 'Panel thiếu hàng Độ rộng nét cho stroke');
  await widthRow.locator('.btn:has-text("3")').click();
  await page.waitForTimeout(150);
  const styleState = await page.evaluate(() => {
    const f = window.__geoDraw.factory;
    const m = f
      .getAllManaged()
      .find((x) => x.uid === window.__testStrokeUid);
    return {
      width: m.record.params.style?.strokeWidth ?? null,
      lastOp: window.__geoDraw.history.lastOp,
    };
  });
  ok(styleState.width === 3, `Đổi đậm nét thất bại: ${styleState.width}`);
  ok(styleState.lastOp?.type === 'style', `op cuối phải là style, nhận ${styleState.lastOp?.type}`);
  console.log('Select stroke + đổi style qua panel OK');

  // --- 6. Save/load .json giữ nguyên nét (số điểm khớp) ---
  const jsonBefore = await page.evaluate(() => window.__geoDraw.projectToJson());
  ok(jsonBefore.includes('"stroke"'), 'JSON thiếu elType stroke');
  const tmpJson = path.join(os.tmpdir(), 'geodraw-e2e-pen.json');
  fs.writeFileSync(tmpJson, jsonBefore);
  page.once('dialog', (d) => d.accept());
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.locator('#openBtn').click(),
  ]);
  await chooser.setFiles(tmpJson);
  await page.waitForTimeout(400);
  const loaded = await page.evaluate(() => {
    const m = window.__geoDraw.factory
      .getAllManaged()
      .find((x) => x.record.elType === 'stroke');
    return {
      uid: m?.uid ?? null,
      pts: m?.record.params.pts ?? [],
      styleWidth: m?.record.params.style?.strokeWidth ?? null,
    };
  });
  ok(loaded.uid !== null, 'Load file mất nét vẽ');
  ok(
    JSON.stringify(loaded.pts) === JSON.stringify(strokeInfo.pts),
    'Load file sai tọa độ nét',
  );
  ok(loaded.styleWidth === 3, 'Load file mất style strokeWidth');
  console.log('Save/load .json giữ nét + style OK');

  // --- 7. TikZ export không lỗi khi có stroke (bỏ qua theo thiết kế) ---
  for (const mode of ['macro', 'coordinate']) {
    const tikz = await page.evaluate((m) => window.__geoDraw.exportTikZ({ mode: m }), mode);
    ok(tikz.includes('tikzpicture'), `${mode}: TikZ hỏng khi có stroke`);
  }
  console.log('TikZ export bỏ qua nét vẽ ở cả 2 mode OK');

  await page.screenshot({ path: 'docs/e2e-pen.png' });
  await browser.close();

  if (errors.length > 0) {
    console.error('\nLỖI PHÁT HIỆN:');
    for (const e of [...new Set(errors)]) console.error(' -', e);
    process.exit(1);
  }
  console.log('\nE2E PEN PASSED — kéo tạo nét, click không rác, Esc hủy, undo/redo, select+style, save/load, TikZ skip');
};

run().catch((e) => {
  console.error('E2E PEN FAILED:', e.message);
  process.exit(1);
});

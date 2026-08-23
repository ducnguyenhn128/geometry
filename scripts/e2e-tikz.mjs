import { chromium } from 'playwright';
import { mkdirSync, readFileSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';

const BASE = process.env.BASE_URL ?? 'http://localhost:4173/';
const OUT_DIR = resolve('docs/e2e-downloads');

const errors = [];
const ok = (cond, msg) => {
  if (!cond) errors.push(msg);
};

const run = async () => {
  rmSync(OUT_DIR, { recursive: true, force: true });
  mkdirSync(OUT_DIR, { recursive: true });

  const browser = await chromium.launch();
  const context = await browser.newContext({
    acceptDownloads: true,
    permissions: ['clipboard-read', 'clipboard-write'],
  });
  const page = await context.newPage();
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`console: ${msg.text()}`);
  });

  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForSelector('#jxgbox svg');
  await page.waitForTimeout(300);

  // --- 1. Dựng hình qua API → panel tự sinh mã macro ---
  await page.evaluate(() => {
    const f = window.__geoDraw.factory;
    const a = f.createFreePoint(0, 0);
    const b = f.createFreePoint(4, 0);
    f.createFreePoint(1, 3); // C — chỉ để trung điểm/panel có dữ liệu
    f.createSegment(a, b);
    const m = f.createMidpoint(a, b);
    void m;
  });
  await page.waitForTimeout(400); // debounce 200ms

  let code = await page.locator('#tikzCode').textContent();
  ok(code.includes('\\tkzDefPoint(0,0){A}'), `Panel thiếu DefPoint A: ${code.slice(0, 120)}`);
  ok(code.includes('\\tkzDrawSegment(A,B)'), 'Panel thiếu DrawSegment(A,B)');
  ok(code.includes('\\tkzGetPoint'), 'Panel thiếu GetPoint trung điểm');

  // --- 2. Đổi mode sang coordinate ---
  await page.selectOption('#tikzMode', 'coordinate');
  await page.waitForTimeout(100);
  code = await page.locator('#tikzCode').textContent();
  ok(code.includes('\\coordinate (A) at (0,0);'), 'Coordinate mode thiếu \\coordinate');
  ok(!code.includes('tkz'), `Coordinate mode vẫn chứa tkz`);

  // --- 3. Tắt comments ---
  await page.selectOption('#tikzMode', 'macro');
  await page.uncheck('#tikzComments');
  await page.waitForTimeout(100);
  code = await page.locator('#tikzCode').textContent();
  ok(!code.includes('% ---'), 'Comments tắt nhưng vẫn còn khối % ---');

  // bật lại + scale
  await page.check('#tikzComments');
  await page.fill('#tikzScale', '2');
  await page.waitForTimeout(100);
  code = await page.locator('#tikzCode').textContent();
  ok(code.includes('\\tkzDefPoint(8,0){B}'), 'Scale=2 không nhân tọa độ B');
  await page.fill('#tikzScale', '1');
  await page.waitForTimeout(100);

  // --- 4. API exposed ---
  const apiMacro = await page.evaluate(() =>
    window.__geoDraw.exportTikZ({ mode: 'macro' }),
  );
  ok(apiMacro.includes('\\usepackage{tkz-euclide}'), 'API macro thiếu preamble tkz-euclide');
  const apiCoord = await page.evaluate(() =>
    window.__geoDraw.exportTikZ({ mode: 'coordinate', standalone: false }),
  );
  ok(
    !apiCoord.includes('documentclass') && apiCoord.includes('\\coordinate'),
    'API coordinate bare sai cấu trúc',
  );

  // --- 5. Copy vào clipboard ---
  await page.click('#tikzCopyBtn');
  await page.waitForTimeout(200);
  const clip = await page.evaluate(() => navigator.clipboard.readText());
  ok(clip.includes('\\tkzDefPoint(0,0){A}'), 'Clipboard không chứa mã');

  // --- 6. Tải .tex qua download event ---
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.click('#tikzDownloadBtn'),
  ]);
  const fileName = download.suggestedFilename();
  ok(/^tikz-\d{8}-\d{6}\.tex$/.test(fileName), `Tên file .tex sai mẫu: ${fileName}`);
  await download.saveAs(resolve(OUT_DIR, fileName));
  const saved = readFileSync(resolve(OUT_DIR, fileName), 'utf8');
  ok(saved.includes('\\begin{tikzpicture}'), '.tex tải về thiếu tikzpicture');

  // --- 7. Preview TikZJax (CDN thật — lần đầu ~15MB) ---
  await page.click('#tikzCompileBtn');
  let compiled = false;
  try {
    await page.waitForSelector('#tikzPreviewContainer svg', { timeout: 150_000 });
    compiled = true;
  } catch {
    // offline/timeout — phải rơi vào nhánh lỗi thân thiện
  }
  if (compiled) {
    const noteText = await page.locator('.tikz-note').textContent();
    ok(
      noteText.includes('CHẾ ĐỘ TỌA ĐỘ'),
      `Note preview sai nội dung: ${noteText}`,
    );
    console.log('Preview TikZJax: SVG biên dịch OK');
  } else {
    const noteText = (await page.locator('.tikz-note').textContent()) ?? '';
    ok(noteText.includes('Không biên dịch'), 'Offline nhưng không báo lỗi thân thiện');
    console.warn('WARN: CDN không tới được → chỉ kiểm nhánh lỗi thân thiện');
  }

  // --- 8. Xóa hết → panel về placeholder ---
  await page.evaluate(() => {
    for (const m of [...window.__geoDraw.factory.getAllManaged()]) {
      window.__geoDraw.factory.remove(m.element);
    }
  });
  await page.waitForTimeout(400);
  code = await page.locator('#tikzCode').textContent();
  ok(code.includes('Vẽ hình để sinh mã'), 'Sau xóa hết panel không về placeholder');

  await page.screenshot({ path: 'docs/e2e-tikz.png' });
  await browser.close();

  if (errors.length > 0) {
    console.error('\nLỖI PHÁT HIỆN:');
    for (const e of [...new Set(errors)]) console.error(' -', e);
    process.exit(1);
  }
  console.log('\nE2E TIKZ PASSED — panel sinh mã/đổi mode/options/copy/tải .tex đúng');
};

run().catch((e) => {
  console.error('E2E TIKZ FAILED:', e.message);
  process.exit(1);
});

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';

const BASE = process.env.BASE_URL ?? 'http://localhost:4173/';

const errors = [];
const ok = (cond, msg) => {
  if (!cond) errors.push(msg);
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

  const fillRow = page.locator('.prop-row:has(label:text-is("Màu tô"))');

  // --- 1. Tạo tam giác + đa giác qua API, về tool Chọn ---
  await page.evaluate(() => {
    const f = window.__geoDraw.factory;
    const a = f.createFreePoint(0, 0);
    const b = f.createFreePoint(4, 0);
    const c = f.createFreePoint(1, 3);
    f.createPolygon([a, b, c]);
  });
  await page.locator('#toolGroup .tool-btn[title*="Chọn / Di chuyển"]').first().click();
  await page.waitForTimeout(150);

  const polyUid = await page.evaluate(() => {
    const poly = window.__geoDraw.factory
      .getAllManaged()
      .find((m) => m.record.elType === 'polygon');
    window.__testPolyUid = poly.uid;
    return poly.uid;
  });
  ok(!!polyUid, 'Không tạo được đa giác');
  console.log('Đã tạo tam giác ABC + đa giác:', polyUid);

  const readPoly = () =>
    page.evaluate(() => {
      const f = window.__geoDraw.factory;
      const el = f.getElementById(window.__testPolyUid);
      const m = f.getAllManaged().find((x) => x.uid === window.__testPolyUid);
      return {
        visPropFill: el.getAttribute('fillColor'),
        styleFill: m.record.params.style?.fillColor ?? null,
        styleOpacity: m.record.params.style?.fillOpacity ?? null,
        lastOp: window.__geoDraw.history.lastOp,
        canUndo: window.__geoDraw.history.canUndo,
        canRedo: window.__geoDraw.history.canRedo,
      };
    });

  // --- 2. Chọn đa giác → panel hiện hàng Màu tô; highlight KHÔNG nhuộm miền ---
  await page.evaluate(() => {
    const f = window.__geoDraw.factory;
    const el = f.getElementById(window.__testPolyUid);
    window.__geoDraw.selection.set([el]);
  });
  await page.waitForTimeout(200);
  ok(await fillRow.isVisible(), 'Panel thiếu hàng "Màu tô" khi chọn đa giác');
  let p = await readPoly();
  ok(
    p.visPropFill === '#3b82f6',
    `Highlight phải giữ nguyên màu tô mặc định, nhận ${p.visPropFill}`,
  );
  console.log('Chọn đa giác: hàng Màu tô hiển thị, miền không bị nhuộm amber OK');

  // --- 3. Bấm swatch xanh lá (#16a34a) trong hàng Màu tô ---
  await fillRow.locator('.color-swatch[title="#16a34a"]').click();
  await page.waitForTimeout(150);
  p = await readPoly();
  ok(p.styleFill === '#16a34a', `record.params.style.fillColor sai: ${p.styleFill}`);
  ok(p.visPropFill === '#16a34a', `Canvas visProp fillColor sai: ${p.visPropFill}`);
  ok(p.lastOp?.type === 'style', `op cuối phải là style, nhận ${p.lastOp?.type}`);
  const activeTitle = await fillRow.locator('.color-swatch.active').getAttribute('title');
  ok(activeTitle === '#16a34a', `Swatch active sai: ${activeTitle}`);
  console.log('Bấm swatch #16a34a: record + canvas + active-state OK');

  // --- 4. Undo/redo từng lần tô màu ---
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(120);
  p = await readPoly();
  ok(p.styleFill === null, `Undo tô màu phải xóa fillColor khỏi record, nhận ${p.styleFill}`);
  ok(p.canRedo, 'Sau undo phải redo được');
  console.log('Undo tô màu về mặc định OK');
  await page.keyboard.press('Control+y');
  await page.waitForTimeout(120);
  p = await readPoly();
  ok(p.styleFill === '#16a34a' && p.visPropFill === '#16a34a', 'Redo tô màu thất bại');
  console.log('Redo tô màu OK');

  // --- 5. Tô lúc đang chọn rồi bỏ chọn: màu phải giữ nguyên (không revert) ---
  await page.keyboard.press('Escape'); // bỏ chọn
  await page.waitForTimeout(150);
  p = await readPoly();
  ok(p.visPropFill === '#16a34a', `Bỏ chọn làm mất màu tô trên canvas: ${p.visPropFill}`);
  console.log('Bỏ chọn giữ nguyên màu tô OK');

  // --- 6. Đang tô 0% mà chọn swatch mới → tự nâng opacity 25% ---
  await page.evaluate(() => {
    const f = window.__geoDraw.factory;
    f.setStyle(f.getElementById(window.__testPolyUid), { fillOpacity: 0 });
  });
  await page.evaluate(() => {
    const el = window.__geoDraw.factory.getElementById(window.__testPolyUid);
    window.__geoDraw.selection.set([el]);
  });
  await page.waitForTimeout(150);
  await fillRow.locator('.color-swatch[title="#dc2626"]').click();
  await page.waitForTimeout(150);
  p = await readPoly();
  ok(
    p.styleFill === '#dc2626' && p.styleOpacity === 0.25,
    `Tô khi đang 0% phải nâng 25%: fill=${p.styleFill}, opacity=${p.styleOpacity}`,
  );
  await page.keyboard.press('Escape');
  console.log('Auto-nâng opacity 0% -> 25% khi tô màu OK');

  // --- 7. Multi-select 2 đa giác cùng tô một màu ---
  await page.evaluate(() => {
    const f = window.__geoDraw.factory;
    const d = f.createFreePoint(6, 0);
    const e = f.createFreePoint(9, 1);
    const g = f.createFreePoint(8, 4);
    f.createPolygon([d, e, g]);
  });
  await page.waitForTimeout(120);
  await page.evaluate(() => {
    const f = window.__geoDraw.factory;
    const polys = f.getAllManaged().filter((m) => m.record.elType === 'polygon');
    window.__geoDraw.selection.set(polys.map((m) => m.element));
  });
  await page.waitForTimeout(150);
  await fillRow.locator('.color-swatch[title="#7c3aed"]').click();
  await page.waitForTimeout(150);
  const fills = await page.evaluate(() =>
    window.__geoDraw.factory
      .getAllManaged()
      .filter((m) => m.record.elType === 'polygon')
      .map((m) => m.record.params.style?.fillColor),
  );
  ok(
    fills.every((c) => c === '#7c3aed'),
    `Multi-select tô sai: [${fills}]`,
  );
  await page.keyboard.press('Escape');
  console.log(`Multi-select tô đồng loạt 2 đa giác OK (${fills.join(', ')})`);

  // --- 8. Save/load .json giữ màu tô ---
  const jsonBefore = await page.evaluate(() => window.__geoDraw.projectToJson());
  const tmpJson = path.join(os.tmpdir(), 'geodraw-e2e-fill.json');
  fs.writeFileSync(tmpJson, jsonBefore);
  page.once('dialog', (d) => d.accept());
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.locator('#openBtn').click(),
  ]);
  await chooser.setFiles(tmpJson);
  await page.waitForTimeout(400);
  const loadedFills = await page.evaluate(() =>
    window.__geoDraw.factory
      .getAllManaged()
      .filter((m) => m.record.elType === 'polygon')
      .map((m) => ({
        fill: m.record.params.style?.fillColor ?? null,
        visProp: m.element.getAttribute('fillColor'),
      })),
  );
  ok(
    loadedFills.length === 2 && loadedFills.every((f) => f.fill === '#7c3aed' && f.visProp === '#7c3aed'),
    `Load file mất màu tô: ${JSON.stringify(loadedFills)}`,
  );
  console.log('Save/load .json giữ màu tô OK');

  // --- 9. Export TikZ chứa definecolor + fill=gdcN (macro mode) ---
  const tikz = await page.evaluate(() => window.__geoDraw.exportTikZ({ mode: 'macro' }));
  ok(tikz.includes('\\definecolor{gdc1}{RGB}{124,58,237}'), 'TikZ thiếu \\definecolor tím');
  ok(/\\tkzDrawPolygon\[fill=gdc\d+,fill opacity=/.test(tikz), 'TikZ thiếu fill=gdcN trên \\tkzDrawPolygon');
  console.log('Export TikZ macro chứa fill=gdcN OK');

  await page.screenshot({ path: 'docs/e2e-fill.png' });
  await browser.close();

  if (errors.length > 0) {
    console.error('\nLỖI PHÁT HIỆN:');
    for (const e of [...new Set(errors)]) console.error(' -', e);
    process.exit(1);
  }
  console.log('\nE2E FILL PASSED - tô màu đa giác: panel, undo/redo, multi-select, save/load, TikZ');
};

run().catch((e) => {
  console.error('E2E FILL FAILED:', e.message);
  process.exit(1);
});

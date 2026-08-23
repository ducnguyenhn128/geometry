import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';

const BASE = process.env.BASE_URL ?? 'http://localhost:4173/';

const errors = [];
const ok = (cond, msg) => {
  if (!cond) errors.push(msg);
};
const approx = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;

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

  const managed = () =>
    page.evaluate(() =>
      window.__geoDraw.factory.getAllManaged().map((m) => ({
        uid: m.uid,
        elType: m.record.elType,
        name: m.element.name,
        x: typeof m.element.X === 'function' ? m.element.X() : null,
        y: typeof m.element.Y === 'function' ? m.element.Y() : null,
        scr: m.element.coords ? m.element.coords.scrCoords.slice(1) : null,
      })),
    );
  const hist = () =>
    page.evaluate(() => {
      const h = window.__geoDraw.history;
      return { canUndo: h.canUndo, canRedo: h.canRedo, last: h.lastOp?.type, next: h.nextOp?.type };
    });
  const btnState = () =>
    page.evaluate(() => ({
      undoDisabled: document.getElementById('undoBtn').disabled,
      redoDisabled: document.getElementById('redoBtn').disabled,
    }));

  // --- 1. Tạo hình: điểm A qua tool UI, B/C + đoạn BC qua API ---
  await page.locator('#toolGroup .tool-btn[title*="Điểm"]').first().click();
  let box = await page.locator('#jxgbox').boundingBox();
  await page.mouse.click(box.x + box.width * 0.25, box.y + box.height * 0.3);
  await page.waitForTimeout(120);

  await page.evaluate(() => {
    const f = window.__geoDraw.factory;
    const b = f.createFreePoint(4, 0);
    const c = f.createFreePoint(1, 3);
    f.createSegment(b, c);
  });

  // Quan trọng: về lại tool Chọn/Di chuyển để kéo/chọn được (non-pointer => fixed:true)
  await page.locator('#toolGroup .tool-btn[title*="Chọn / Di chuyển"]').first().click();
  await page.waitForTimeout(100);

  let items = await managed();
  ok(items.length === 4, `Kỳ vọng 4 đối tượng ban đầu, nhận ${items.length}`);
  const uidBefore = items.map((i) => i.uid).sort();
  console.log('Ban đầu:', items.length, 'đối tượng');

  // --- 2. Undo từng bước tới rỗng, kiểm nút header disable đúng ---
  await page.keyboard.press('Control+z'); // xóa đoạn
  await page.keyboard.press('Control+z'); // xóa C
  await page.keyboard.press('Control+z'); // xóa B
  ok((await managed()).length === 1, 'Sau 3 lần undo còn 1 đối tượng (điểm A)');
  await page.locator('#undoBtn').click(); // xóa A (qua nút header)
  items = await managed();
  ok(items.length === 0, `Undo hết phải rỗng, nhận ${items.length}`);
  let bs = await btnState();
  ok(bs.undoDisabled && !bs.redoDisabled, 'Hết undo: undoBtn disabled, redoBtn enabled');
  ok((await hist()).canUndo === false, 'history.canUndo = false khi rỗng');
  console.log('Undo hết -> rỗng, nút disable đúng');

  // --- 3. Redo toàn bộ: đối tượng tái tạo với CÙNG uid ---
  for (let i = 0; i < 4; i++) await page.locator('#redoBtn').click();
  items = await managed();
  ok(items.length === 4, `Sau 4 lần redo đủ 4 đối tượng, nhận ${items.length}`);
  const uidAfter = items.map((i) => i.uid).sort();
  ok(
    JSON.stringify(uidAfter) === JSON.stringify(uidBefore),
    'Redo phải tái tạo đúng uid (id ổn định)',
  );
  bs = await btnState();
  ok(!bs.undoDisabled && bs.redoDisabled, 'Đủ redo: redoBtn disabled');
  console.log('Redo đầy đủ, uid giữ nguyên');

  // --- 4. Kéo A bằng chuột -> 1 op move; undo về đúng vị trí cũ ---
  const ptA = (await managed()).find((p) => p.name === 'A');
  ok(!!ptA, 'Thiếu điểm A để test kéo');
  box = await page.locator('#jxgbox').boundingBox();
  const [ax, ay] = ptA.scr;
  await page.mouse.move(box.x + ax, box.y + ay);
  await page.mouse.down();
  await page.mouse.move(box.x + ax + 70, box.y + ay - 45, { steps: 10 });
  await page.mouse.up();
  await page.waitForTimeout(250);

  const moved = (await managed()).find((p) => p.name === 'A');
  ok(
    !approx(moved.x, ptA.x) || !approx(moved.y, ptA.y),
    'Kéo A nhưng tọa độ không đổi',
  );
  let h = await hist();
  ok(h.last === 'move', `op cuối phải là move, nhận ${h.last}`);
  await page.keyboard.press('Control+z');
  const back = (await managed()).find((p) => p.name === 'A');
  ok(approx(back.x, ptA.x) && approx(back.y, ptA.y), 'Undo kéo không trả về đúng vị trí cũ');
  await page.keyboard.press('Control+y');
  const moved2 = (await managed()).find((p) => p.name === 'A');
  ok(approx(moved2.x, moved.x) && approx(moved2.y, moved.y), 'Redo kéo không về lại vị trí mới');
  console.log(
    `Kéo A: (${ptA.x.toFixed(2)}, ${ptA.y.toFixed(2)}) -> (${moved.x.toFixed(2)}, ${moved.y.toFixed(2)}) | undo/redo vị trí khớp`,
  );

  // --- 5. Rename A -> P qua property panel, undo/redo tên ---
  await page.mouse.click(box.x + moved2.scr[0], box.y + moved2.scr[1]);
  const input = page.locator('.property-panel .prop-input');
  await input.fill('P');
  await input.dispatchEvent('change');
  await page.waitForTimeout(150);

  let namesNow = (await managed()).map((i) => i.name);
  ok(namesNow.includes('P') && !namesNow.includes('A'), `Rename thất bại: [${namesNow}]`);
  await page.keyboard.press('Escape'); // bỏ chọn + thoát input
  await page.locator('#jxgbox').click({ position: { x: 5, y: 5 } }).catch(() => {});
  await page.keyboard.press('Control+z');
  namesNow = (await managed()).map((i) => i.name);
  ok(namesNow.includes('A') && !namesNow.includes('P'), `Undo rename thất bại: [${namesNow}]`);
  await page.keyboard.press('Control+y');
  namesNow = (await managed()).map((i) => i.name);
  ok(namesNow.includes('P'), 'Redo rename thất bại');
  console.log('Rename A->P undo/redo OK');

  // --- 6. Style (màu + ẩn) 1 op duy nhất, undo phục hồi cả hai ---
  await page.evaluate(() => {
    const f = window.__geoDraw.factory;
    const seg = f.getAllManaged().find((m) => m.record.elType === 'segment');
    window.__testSegUid = seg.uid;
    f.setStyle(seg.element, { strokeColor: '#ff0000', visible: false });
  });
  await page.waitForTimeout(120);
  const styled = await page.evaluate(() => {
    const el = window.__geoDraw.factory.getElementById(window.__testSegUid);
    return { color: el.getAttribute('strokeColor'), visible: el.getAttribute('visible') };
  });
  ok(styled.color === '#ff0000' && styled.visible === false, 'setStyle chưa áp dụng');
  await page.keyboard.press('Control+z');
  const restored = await page.evaluate(() => {
    const el = window.__geoDraw.factory.getElementById(window.__testSegUid);
    return { color: el.getAttribute('strokeColor'), visible: el.getAttribute('visible') };
  });
  ok(restored.visible !== false && restored.color !== '#ff0000', 'Undo style thất bại');
  console.log(`Style undo OK (màu ${styled.color} -> ${restored.color}, hiện lại)`);

  // --- 7. Xóa cascade (B kéo theo đoạn BC) rồi undo khôi phục đủ cây ---
  const ptB = (await managed()).find((p) => p.name === 'B');
  await page.mouse.click(box.x + ptB.scr[0], box.y + ptB.scr[1]);
  await page.keyboard.press('Delete');
  await page.waitForTimeout(150);
  let afterDel = await managed();
  ok(afterDel.length === 2, `Xóa B phải cascade đoạn -> còn 2, nhận ${afterDel.length}`);
  await page.keyboard.press('Control+z');
  afterDel = await managed();
  ok(afterDel.length === 4, `Undo xóa cascade phải đủ 4, nhận ${afterDel.length}`);
  const uidFinal = afterDel.map((i) => i.uid).sort();
  ok(
    JSON.stringify(uidFinal) === JSON.stringify(uidBefore),
    'Sau undo cascade, tập uid phải khớp ban đầu',
  );
  console.log('Xóa cascade B + undo khôi phục đủ cây OK');

  // --- 8. Trạng thái giữa phiên: history nhất quán ---
  h = await hist();
  ok(typeof h.canUndo === 'boolean' && typeof h.canRedo === 'boolean', 'history state lệch kiểu');

  // --- 9. Save/Load dự án .json ---
  const jsonBefore = await page.evaluate(() => window.__geoDraw.projectToJson());

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('#saveBtn').click(),
  ]);
  ok(
    /^hinh-hoc-\d{8}-\d{6}\.json$/.test(download.suggestedFilename()),
    `Tên tệp lưu không đúng mẫu: ${download.suggestedFilename()}`,
  );

  // Phá hình (xóa đoạn) rồi mở lại bằng CHÍNH luồng UI: confirm + filechooser
  await page.evaluate(() => {
    const f = window.__geoDraw.factory;
    f.remove(f.getElementById(window.__testSegUid));
  });
  ok((await managed()).length === 3, 'Phá hình chưa đúng (kỳ vọng còn 3)');

  const tmpJson = path.join(os.tmpdir(), 'geodraw-e2e-project.json');
  fs.writeFileSync(tmpJson, jsonBefore);
  page.once('dialog', (d) => d.accept());
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.locator('#openBtn').click(),
  ]);
  await chooser.setFiles(tmpJson);
  await page.waitForTimeout(400);

  const itemsLoaded = await managed();
  ok(itemsLoaded.length === 4, `Mở tệp phải tái tạo 4 đối tượng, nhận ${itemsLoaded.length}`);
  // So sánh canonical: sắp key mọi mức để bất khả biến thứ tự property
  const canon = (v) => {
    if (Array.isArray(v)) return v.map(canon);
    if (v && typeof v === 'object') {
      const o = {};
      for (const k of Object.keys(v).sort()) o[k] = canon(v[k]);
      return o;
    }
    return v;
  };
  const norm = (j) =>
    JSON.stringify(
      canon(JSON.parse(j)).records.sort((a, b) => a.uid.localeCompare(b.uid)),
    );
  const jsonAfter = await page.evaluate(() => window.__geoDraw.projectToJson());
  ok(norm(jsonAfter) === norm(jsonBefore), 'Save→load không tái tạo đúng 100% records');
  const hOpen = await hist();
  ok(hOpen.canUndo && !hOpen.canRedo, 'Sau khi mở: history = baseline create-ops (undo về trạng thái đã mở)');
  console.log('Save/Open .json tái tạo 100% records + history baseline OK');

  // Tệp hỏng → báo lỗi status, hình giữ nguyên
  await page.evaluate(() => window.__geoDraw.loadFromText('{không phải json', 'hỏng.json'));
  const statusText = (await page.locator('#statusMessage').textContent()) ?? '';
  ok(statusText.includes('Không mở được'), `Status lỗi chưa hiện: ${statusText}`);
  ok((await managed()).length === 4, 'File hỏng làm mất hình hiện tại!');
  console.log('Tệp hỏng bị từ chối an toàn OK');

  // Ctrl+S đi cùng đường save
  let ctrlSaved = false;
  page.once('download', () => {
    ctrlSaved = true;
  });
  await page.keyboard.press('Control+s');
  await page.waitForTimeout(400);
  ok(ctrlSaved, 'Ctrl+S không tải tệp');
  console.log('Ctrl+S tải tệp OK');

  // --- 10. Context menu ---
  box = await page.locator('#jxgbox').boundingBox();

  // Định vị mục menu theo label span (button còn chứa kbd shortcut nên
  // :text-is trên button sẽ không khớp)
  const menuItem = (text) =>
    page
      .locator('.context-menu-item')
      .filter({ has: page.locator(`.context-menu-label:text-is("${text}")`) });

  const openMenuAt = async (x, y) => {
    await page.mouse.click(x, y, { button: 'right' });
    await page.waitForSelector('.context-menu:not([hidden])');
  };

  // 10a. Right-click lên điểm B → Xóa qua menu → cascade → undo trọn đơn vị
  const ptB2 = (await managed()).find((p) => p.name === 'B');
  await openMenuAt(box.x + ptB2.scr[0], box.y + ptB2.scr[1]);
  ok(await menuItem('Xóa').isVisible(), 'Menu phần tử thiếu mục Xóa');
  await menuItem('Xóa').click();
  await page.waitForTimeout(200);
  let cnt = (await managed()).length;
  ok(cnt === 2, `Menu Xóa phải cascade B+đoạn về 2, nhận ${cnt}`);
  await page.keyboard.press('Control+z');
  cnt = (await managed()).length;
  ok(cnt === 4, `Undo sau menu-Xóa phải đủ 4, nhận ${cnt}`);
  console.log('Context menu Xóa + cascade + undo OK');

  // 10b. Right-click canvas trống → Chọn tất cả; Esc đóng menu
  await openMenuAt(box.x + box.width * 0.9, box.y + box.height * 0.92);
  await page.keyboard.press('Escape');
  ok(await page.locator('.context-menu').isHidden(), 'Esc phải đóng menu');
  await openMenuAt(box.x + box.width * 0.9, box.y + box.height * 0.92);
  await menuItem('Chọn tất cả').click();
  const selCount = await page.evaluate(() => window.__geoDraw.selection.elements.length);
  ok(selCount === 4, `Chọn tất cả phải chọn 4, nhận ${selCount}`);
  console.log('Context menu Chọn-tất-cả + Esc đóng OK');

  // 10c. Ctrl+A đường phím
  await page.mouse.click(box.x + box.width * 0.05, box.y + box.height * 0.95);
  await page.keyboard.press('Control+a');
  const selCount2 = await page.evaluate(() => window.__geoDraw.selection.elements.length);
  ok(selCount2 === 4, `Ctrl+A phải chọn 4, nhận ${selCount2}`);
  console.log('Ctrl+A chọn tất cả OK');

  // 10d. Ẩn đoạn qua menu (right-click giữa đoạn BC)
  const segScr = await page.evaluate(() => {
    const f = window.__geoDraw.factory;
    const seg = f.getAllManaged().find((x) => x.record.elType === 'segment');
    window.__testSegUid = seg.uid;
    const p1 = f.getElementById(seg.record.parentIds[0]);
    const p2 = f.getElementById(seg.record.parentIds[1]);
    return [
      (p1.coords.scrCoords[1] + p2.coords.scrCoords[1]) / 2,
      (p1.coords.scrCoords[2] + p2.coords.scrCoords[2]) / 2,
    ];
  });
  await openMenuAt(box.x + segScr[0], box.y + segScr[1]);
  await menuItem('Ẩn').click();
  await page.waitForTimeout(150);
  const visState = await page.evaluate(() =>
    window.__geoDraw.factory.getElementById(window.__testSegUid).getAttribute('visible'),
  );
  ok(visState === false, 'Ẩn qua menu thất bại');
  await page.evaluate(() => {
    const el = window.__geoDraw.factory.getElementById(window.__testSegUid);
    window.__geoDraw.factory.setStyle(el, { visible: true });
  });
  console.log('Context menu Ẩn đối tượng OK');

  // 10e. Xóa tất cả (confirm accept) → MỘT undo phục hồi đủ 4
  await openMenuAt(box.x + box.width * 0.9, box.y + box.height * 0.92);
  page.once('dialog', (d) => d.accept());
  await menuItem('Xóa tất cả…').click();
  await page.waitForTimeout(250);
  cnt = (await managed()).length;
  ok(cnt === 0, `Xóa tất cả phải về rỗng, nhận ${cnt}`);
  await page.keyboard.press('Control+z');
  cnt = (await managed()).length;
  ok(cnt === 4, `Undo Xóa-tất-cả phải khôi phục 4, nhận ${cnt}`);
  console.log('Context menu Xóa-tất-cả = 1 đơn vị undo OK');

  // --- 11. Export SVG/PNG ---
  const [dlSvg] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('#exportSvgBtn').click(),
  ]);
  ok(
    /^hinh-hoc-\d{8}-\d{6}\.svg$/.test(dlSvg.suggestedFilename()),
    `Tên file SVG lạ: ${dlSvg.suggestedFilename()}`,
  );
  const svgText = fs.readFileSync(await dlSvg.path(), 'utf8');
  ok(svgText.includes('<svg'), 'SVG xuất ra không hợp lệ');
  const pointNames = await page.evaluate(() =>
    window.__geoDraw.factory
      .getAllManaged()
      .filter((m) => m.record.elType === 'point')
      .map((m) => m.element.name),
  );
  for (const nm of pointNames) {
    ok(svgText.includes(`>${nm}</text>`), `SVG thiếu label điểm ${nm}`);
  }
  console.log(
    `Export SVG: tên file đúng mẫu, chứa đủ ${pointNames.length} label điểm (${pointNames.join(',')})`,
  );

  const [dlPng] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('#exportPngBtn').click(),
  ]);
  ok(
    /^hinh-hoc-\d{8}-\d{6}\.png$/.test(dlPng.suggestedFilename()),
    `Tên file PNG lạ: ${dlPng.suggestedFilename()}`,
  );
  const pngBuf = fs.readFileSync(await dlPng.path());
  ok(
    pngBuf[0] === 0x89 && pngBuf[1] === 0x50 && pngBuf[2] === 0x4e && pngBuf[3] === 0x47,
    'PNG sai signature',
  );
  ok(pngBuf.length > 1024, `PNG quá nhỏ (${pngBuf.length} bytes)`);
  console.log(`Export PNG: ${pngBuf.length} bytes, signature đúng`);

  await page.screenshot({ path: 'docs/e2e-history.png' });
  await browser.close();

  if (errors.length > 0) {
    console.error('\nLỖI PHÁT HIỆN:');
    for (const e of [...new Set(errors)]) console.error(' -', e);
    process.exit(1);
  }
  console.log('\nE2E HISTORY PASSED - undo/redo + move/rename/style/cascade hoạt động đúng');
};

run().catch((e) => {
  console.error('E2E HISTORY FAILED:', e.message);
  process.exit(1);
});

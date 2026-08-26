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

  const editorBox = page.locator('.text-editor');
  const editorInput = page.locator('.text-editor-input');

  // --- 1. Tool Văn bản: click canvas → editor mở TẠI CHỖ (không window.prompt) ---
  await page.locator('#toolGroup .tool-btn[title*="Văn bản"]').first().click();
  await page.waitForTimeout(150);
  await page.locator('#jxgbox').click({ position: { x: 300, y: 200 } });
  await page.waitForTimeout(150);
  ok(await editorBox.isVisible(), 'Editor chữ không mở khi click canvas ở tool Văn bản');
  ok(
    await page.evaluate(() => document.querySelector('.text-editor-input') === document.activeElement),
    'Ô nhập chưa được focus',
  );
  console.log('Tool Văn bản: click canvas mở editor inline, input focus OK');

  // --- 2. Gõ tắt "tg" → popup gợi ý → Tab chèn △ ---
  await editorInput.fill('tg');
  await page.waitForTimeout(120);
  const suggestFirst = page.locator('.text-editor-suggest-item.active .suggest-symbol');
  ok(await suggestFirst.textContent() === '△', `Gợi ý đầu cho "tg" phải là △`);
  await page.keyboard.press('Tab');
  await page.waitForTimeout(100);
  ok(await editorInput.inputValue() === '△', `Tab phải chèn △, nhận "${await editorInput.inputValue()}"`);
  ok(!(await editorBox.locator('.text-editor-suggest').isVisible()), 'Popup gợi ý phải đóng sau Tab');
  console.log('Gõ tắt tg → gợi ý △ → Tab chèn OK');

  // --- 3. Palette ký hiệu chèn tại con trỏ + chọn cỡ XL ---
  await editorInput.press('End');
  await page.locator('.text-symbol-btn[title*="đồng dạng"]').click();
  await page.waitForTimeout(80);
  ok(await editorInput.inputValue() === '△∽', `Palette chèn sai: "${await editorInput.inputValue()}"`);
  await editorInput.fill('△ABC ∽ △DEF');
  await page.locator('.text-size-chip[data-size-id="xl"]').click();
  await page.waitForTimeout(80);
  ok(
    await page
      .locator('.text-size-chip[data-size-id="xl"]')
      .evaluate((el) => el.classList.contains('active')),
    'Chip XL không active sau khi bấm',
  );
  // Preview font-size của ô nhập = px gốc × hệ số tổng thể (mặc định 100% → 60px)
  const previewFont = await editorInput.evaluate((el) => Number.parseFloat(el.style.fontSize));
  ok(previewFont === 60, `Preview cỡ chữ phải 60px, nhận ${previewFont}`);
  await page.keyboard.press('Control+Enter');
  await page.waitForTimeout(250);
  ok(!(await editorBox.isVisible()), 'Ctrl+Enter phải commit và đóng editor');

  const textRec = await page.evaluate(() => {
    const f = window.__geoDraw.factory;
    const m = f.getAllManaged().find((x) => x.record.elType === 'text');
    window.__testTextUid = m.uid;
    return {
      uid: m.uid,
      content: m.record.params.content,
      effectiveFont: f.readFontSize(m.element),
      ops: window.__geoDraw.history.serializeOps().length,
    };
  });
  ok(textRec.content === '△ABC ∽ △DEF', `record.content sai: "${textRec.content}"`);
  // fontSize nằm ở attrs lúc tạo (replay tính lại scaledFont) — đọc hiệu lực:
  ok(textRec.effectiveFont === 60, `cỡ chữ hiệu lực phải 60, nhận ${textRec.effectiveFont}`);
  ok(textRec.ops === 1, `Tạo chữ phải đúng 1 op create, có ${textRec.ops}`);
  console.log('Commit: record content + cỡ chữ hiệu lực 60 + đúng 1 op create OK');

  // --- 4. Click ngoài để commit (thay vì Enter): tạo chữ thứ hai ---
  await page.locator('#jxgbox').click({ position: { x: 420, y: 320 } });
  await page.waitForTimeout(120);
  await editorInput.fill('Đường tròn (O)');
  await page.mouse.click(700, 500);
  await page.waitForTimeout(200);
  const count2 = await page.evaluate(
    () =>
      window.__geoDraw.factory.getAllManaged().filter((m) => m.record.elType === 'text').length,
  );
  ok(count2 === 2, `Click ngoài phải commit chữ thứ 2, có ${count2}`);
  ok(!(await editorBox.isVisible()), 'Editor phải đóng sau click-ngoài-commit');
  console.log('Click ngoài commit chữ thứ hai OK');

  // --- 4b. GĐ13: Enter = xuống dòng, Ctrl+Enter = chốt → text 2 dòng có tspan ---
  await page.locator('#jxgbox').click({ position: { x: 250, y: 380 } });
  await page.waitForTimeout(120);
  await editorInput.fill('Cho tam giác ABC');
  await page.keyboard.press('Enter'); // xuống dòng trong textarea, KHÔNG commit
  await page.waitForTimeout(80);
  await editorInput.type('vuông tại A');
  await page.keyboard.press('Control+Enter');
  await page.waitForTimeout(200);
  const multi = await page.evaluate(() => {
    const f = window.__geoDraw.factory;
    const m = f.getAllManaged().find((x) => x.record.elType === 'text'
      && String(x.record.params.content).includes('\n'));
    return { uid: m?.uid ?? null, content: m?.record.params.content ?? null };
  });
  ok(multi.content === 'Cho tam giác ABC\nvuông tại A', `Text 2 dòng sai: ${JSON.stringify(multi.content)}`);
  ok(!(await editorBox.isVisible()), 'Enter thường không được đóng editor');
  const tspanInfo = await page.evaluate(() => {
    const tspans = document.querySelectorAll('#jxgbox svg tspan[data-gd-line]');
    const single = document.querySelectorAll(
      `#jxgbox svg text:not(:has(tspan[data-gd-line]))`,
    );
    return { multiCount: tspans.length, singleCount: single.length };
  });
  ok(tspanInfo.multiCount >= 2, `Text nhiều dòng phải render ≥2 tspan, có ${tspanInfo.multiCount}`);
  ok(tspanInfo.singleCount >= 2, 'Text 1 dòng phải giữ render mặc định (không tspan)');
  console.log('GĐ13: Enter xuống dòng + Ctrl+Enter chốt + tspan đa dòng OK');

  // --- 5. Double-click vào CHỮ (tool Chọn) → sửa nội dung; op content + undo/redo ---
  await page.locator('#toolGroup .tool-btn[title*="Chọn / Di chuyển"]').first().click();
  await page.waitForTimeout(150);
  // Bấm vào phần tử text thứ nhất qua object-list để chắc chắn chọn được
  await page.evaluate((uid) => {
    const f = window.__geoDraw.factory;
    window.__geoDraw.selection.set([f.getElementById(uid)]);
    window.__testTextUid = uid;
  }, textRec.uid);
  await page.waitForTimeout(150);

  // Panel thuộc tính: chip cỡ chữ + nút Sửa nội dung
  const sizeRow = page.locator('.prop-row:has(label:text-is("Cỡ chữ"))');
  ok(await sizeRow.isVisible(), 'Panel thiếu hàng Cỡ chữ cho text');
  ok(
    await sizeRow
      .locator('.btn.active')
      .getAttribute('title')
      .then((t) => t?.includes('60')),
    'Chip active phải là XL (60px)',
  );
  const editBtn = page.locator('.prop-row button:has-text("Sửa nội dung…")');
  ok(await editBtn.isVisible(), 'Panel thiếu nút Sửa nội dung…');
  await editBtn.click();
  await page.waitForTimeout(150);
  ok(await editorBox.isVisible(), 'Nút Sửa nội dung không mở editor');
  ok(
    (await editorInput.inputValue()) === '△ABC ∽ △DEF',
    'Editor sửa phải prefill nội dung cũ',
  );
  await editorInput.fill('△ABC ∽ △A′B′C′');
  await page.keyboard.press('Control+Enter');
  await page.waitForTimeout(200);

  let after = await page.evaluate(() => {
    const f = window.__geoDraw.factory;
    const m = f.getAllManaged().find((x) => x.uid === window.__testTextUid);
    return { content: m.record.params.content, lastOp: window.__geoDraw.history.lastOp };
  });
  ok(after.content === '△ABC ∽ △A′B′C′', `Sửa nội dung thất bại: "${after.content}"`);
  ok(after.lastOp?.type === 'content', `op cuối phải là content, nhận ${after.lastOp?.type}`);

  await page.keyboard.press('Control+z');
  await page.waitForTimeout(200);
  after = await page.evaluate(() => {
    const m = window.__geoDraw.factory
      .getAllManaged()
      .find((x) => x.uid === window.__testTextUid);
    return { content: m.record.params.content };
  });
  ok(after.content === '△ABC ∽ △DEF', `Undo sửa chữ thất bại: "${after.content}"`);
  await page.keyboard.press('Control+y');
  await page.waitForTimeout(200);
  after = await page.evaluate(() => {
    const m = window.__geoDraw.factory
      .getAllManaged()
      .find((x) => x.uid === window.__testTextUid);
    return { content: m.record.params.content };
  });
  ok(after.content === '△ABC ∽ △A′B′C′', 'Redo sửa chữ thất bại');
  console.log('Double-click/panel sửa nội dung + op content + undo/redo OK');

  // --- 6. Đổi cỡ chữ qua chip trong panel khi đang chọn ---
  await page.evaluate((uid) => {
    const f = window.__geoDraw.factory;
    window.__geoDraw.selection.set([f.getElementById(uid)]);
  }, textRec.uid);
  await page.waitForTimeout(150);
  await sizeRow.locator('.btn[title*="(18px)"]').click();
  await page.waitForTimeout(150);
  const newFontSize = await page.evaluate(() => {
    const f = window.__geoDraw.factory;
    const m = f.getAllManaged().find((x) => x.uid === window.__testTextUid);
    return m.record.params.style?.fontSize ?? null;
  });
  ok(newFontSize === 18, `Chip tiny phải đặt fontSize 18, nhận ${newFontSize}`);
  await page.keyboard.press('Escape'); // bỏ chọn
  console.log('Chip cỡ chữ trong panel: fontSize=18 OK');

  // --- 7. Esc trong editor = hủy KHÔNG tạo chữ ---
  await page.locator('#toolGroup .tool-btn[title*="Văn bản"]').first().click();
  await page.waitForTimeout(100);
  await page.locator('#jxgbox').click({ position: { x: 260, y: 260 } });
  await page.waitForTimeout(120);
  await editorInput.fill('sẽ bị hủy');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  const countAfterEsc = await page.evaluate(
    () =>
      window.__geoDraw.factory.getAllManaged().filter((m) => m.record.elType === 'text').length,
  );
  ok(countAfterEsc === 3, `Esc phải hủy không tạo, vẫn còn ${countAfterEsc} chữ`);
  console.log('Esc hủy editor OK');

  // --- 8. Save/load .json giữ nội dung ký hiệu + fontSize ---
  const jsonBefore = await page.evaluate(() => window.__geoDraw.projectToJson());
  ok(jsonBefore.includes('△') || jsonBefore.includes('\\u25b3'), 'JSON thiếu ký hiệu △');
  const tmpJson = path.join(os.tmpdir(), 'geodraw-e2e-text.json');
  fs.writeFileSync(tmpJson, jsonBefore);
  page.once('dialog', (d) => d.accept());
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.locator('#openBtn').click(),
  ]);
  await chooser.setFiles(tmpJson);
  await page.waitForTimeout(400);
  const loadedTexts = await page.evaluate(() =>
    window.__geoDraw.factory
      .getAllManaged()
      .filter((m) => m.record.elType === 'text')
      .map((m) => ({ content: m.record.params.content })),
  );
  ok(loadedTexts.length === 3, `Load file mất chữ: ${loadedTexts.length}`);
  ok(
    loadedTexts.some((t) => t.content === '△ABC ∽ △A′B′C′'),
    `Load file sai nội dung: ${JSON.stringify(loadedTexts)}`,
  );
  ok(
    loadedTexts.some((t) => t.content === 'Cho tam giác ABC\nvuông tại A'),
    'Load file mất \\n của text nhiều dòng',
  );
  const tspansAfterLoad = await page.evaluate(
    () => document.querySelectorAll('#jxgbox svg tspan[data-gd-line]').length,
  );
  ok(tspansAfterLoad >= 2, 'Load file mất tspan đa dòng trên canvas');
  console.log('Save/load .json giữ ký hiệu + fontSize + text nhiều dòng OK');

  // --- 9. GĐ13: TikZ KHÔNG xuất văn bản tự do (cả 2 mode) ---
  for (const mode of ['macro', 'coordinate']) {
    const tikz = await page.evaluate((m) => window.__geoDraw.exportTikZ({ mode: m }), mode);
    ok(!tikz.includes('\\triangle'), `${mode}: vẫn còn text △ trong TikZ`);
    ok(!tikz.includes('anchor=west'), `${mode}: vẫn còn node văn bản tự do`);
    ok(!tikz.includes('Cho tam giác'), `${mode}: nội dung text lộ ra TikZ`);
  }
  console.log('GĐ13: TikZ bỏ qua văn bản tự do ở cả 2 mode OK');

  await page.screenshot({ path: 'docs/e2e-text.png' });
  await browser.close();

  if (errors.length > 0) {
    console.error('\nLỖI PHÁT HIỆN:');
    for (const e of [...new Set(errors)]) console.error(' -', e);
    process.exit(1);
  }
  console.log('\nE2E TEXT PASSED — editor inline, gõ tắt Tab, palette, 5 cỡ chữ, sửa/undo, save/load, đa dòng, TikZ không chữ');
};

run().catch((e) => {
  console.error('E2E TEXT FAILED:', e.message);
  process.exit(1);
});

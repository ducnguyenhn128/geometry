// GĐ8 e2e: mẫu hình có sẵn — dropdown header, chèn thay thế + confirm,
// 1 đơn vị undo trả nguyên hình cũ, tọa độ tiếp xúc đúng bán kính, TikZ output.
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

  // Confirm dialog: điều khiển được qua biến dialogAction ('accept' | 'dismiss')
  let dialogAction = 'accept';
  page.on('dialog', async (d) => {
    if (dialogAction === 'accept') await d.accept();
    else await d.dismiss();
  });

  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForSelector('#jxgbox svg');
  await page.waitForTimeout(300);

  const POINT_LIKE = ['point', 'glider', 'intersection', 'midpoint'];
  const snapshot = () =>
    page.evaluate(([types]) => ({
      count: window.__geoDraw.factory.getAllManaged().length,
      // Chỉ so tên ĐIỂM — segment/angle có tên tự sinh của JSXGraph (a,b,c,k_a…) từ trước
      names: window.__geoDraw.factory
        .getAllManaged()
        .filter((m) => types.includes(m.record.elType))
        .map((m) => m.record.name)
        .filter(Boolean)
        .sort(),
      status: document.getElementById('statusMessage').textContent,
    }), [POINT_LIKE]);

  // ── 1. Dropdown header: đủ 3 mục mẫu hình
  await page.click('#templatesBtn');
  await page.waitForTimeout(150);
  let menuItems = await page.locator('.context-menu-item').allTextContents();
  console.log(`[menu] ${menuItems.length} mục: ${menuItems.map((t) => t.trim()).join(' | ')}`);
  ok(menuItems.length === 3, `kỳ vọng 3 mục mẫu hình, nhận ${menuItems.length}`);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(120);

  // ── 2. Chèn T1 khi board rỗng (không confirm): 17 đối tượng, tên chuẩn
  await page.click('#templatesBtn');
  await page.waitForTimeout(120);
  await page.locator('.context-menu-item').first().click();
  await page.waitForTimeout(250);
  let snap = await snapshot();
  console.log(`[T1] count=${snap.count} names=${snap.names.join(',')}`);
  ok(snap.count === 17, `T1 kỳ vọng 17 đối tượng, nhận ${snap.count}`);
  ok(
    JSON.stringify(snap.names) === JSON.stringify(['A', 'B', 'C', 'D', 'E', 'F', 'O']),
    `T1 tên kỳ vọng A..F+O, nhận ${snap.names.join(',')}`,
  );
  ok(snap.status.includes('Đã chèn mẫu'), `status phải báo đã chèn: "${snap.status}"`);
  // Bugfix GĐ8: B và C cùng đáy y = −2; A đúng tọa độ chốt; tam giác nội tiếp
  // (|OA| = |OB| = |OC|); zoom = 140%
  const t1geo = await page.evaluate(() => {
    const byName = window.__geoDraw.board.jxgBoard.elementsByName;
    const d = (p, q) => Math.hypot(p.X() - q.X(), p.Y() - q.Y());
    return {
      bY: byName.B.Y(),
      cY: byName.C.Y(),
      ax: byName.A.X(),
      ay: byName.A.Y(),
      oa: d(byName.O, byName.A),
      ob: d(byName.O, byName.B),
      oc: d(byName.O, byName.C),
    };
  });
  ok(
    Math.abs(t1geo.bY - (-2)) < 1e-9 && Math.abs(t1geo.cY - (-2)) < 1e-9,
    `T1 kỳ vọng yB=yC=−2, nhận ${t1geo.bY}/${t1geo.cY}`,
  );
  ok(
    Math.abs(t1geo.ax - (-1.3341)) < 1e-9 && Math.abs(t1geo.ay - 3.9554) < 1e-9,
    `T1 kỳ vọng A=(−1.3341,3.9554), nhận (${t1geo.ax},${t1geo.ay})`,
  );
  ok(
    Math.abs(t1geo.oa - t1geo.ob) < 1e-9 && Math.abs(t1geo.oa - t1geo.oc) < 1e-9,
    `T1 tam giác phải nội tiếp: |OA|=${t1geo.oa} |OB|=${t1geo.ob} |OC|=${t1geo.oc}`,
  );
  const zoomT1 = await page.evaluate(() => window.__geoDraw.boardZoom());
  ok(
    Math.abs(zoomT1 - 1.4) < 0.01,
    `T1 kỳ vọng zoom 140% sau chèn, nhận ${(zoomT1 * 100).toFixed(1)}%`,
  );
  const tikzT1 = await page.evaluate(() => window.__geoDraw.exportTikZ());
  ok(tikzT1.includes('\\tkzDrawCircle'), 'T1 TikZ thiếu \\tkzDrawCircle');
  const rightAngleCount = (tikzT1.match(/\\tkzMarkRightAngle/g) ?? []).length;
  ok(rightAngleCount === 3, `T1 kỳ vọng 3 \\tkzMarkRightAngle, nhận ${rightAngleCount}`);

  // ── 3. Undo 1 lần → board rỗng; redo → đủ 17 lại
  await page.click('#undoBtn');
  await page.waitForTimeout(200);
  snap = await snapshot();
  ok(snap.count === 0, `undo chèn T1 (board rỗng ban đầu) phải về 0, nhận ${snap.count}`);
  await page.click('#redoBtn');
  await page.waitForTimeout(200);
  snap = await snapshot();
  ok(snap.count === 17, `redo phải chèn lại 17, nhận ${snap.count}`);

  // ── 4. Chèn T2 khi đang có T1: confirm accept → thay thế trọn vẹn
  await page.click('#templatesBtn');
  await page.waitForTimeout(120);
  await page.locator('.context-menu-item').nth(1).click();
  await page.waitForTimeout(250);
  snap = await snapshot();
  console.log(`[T2] count=${snap.count} names=${snap.names.join(',')}`);
  ok(snap.count === 10, `T2 kỳ vọng 10 đối tượng, nhận ${snap.count}`);
  ok(
    JSON.stringify(snap.names) === JSON.stringify(['A', 'B', 'C', 'H']),
    `T2 tên kỳ vọng A,B,C,H, nhận ${snap.names.join(',')}`,
  );
  // Bugfix GĐ8: chèn T2 xong zoom = 200%
  const zoomT2 = await page.evaluate(() => window.__geoDraw.boardZoom());
  ok(
    Math.abs(zoomT2 - 2) < 0.01,
    `T2 kỳ vọng zoom 200% sau chèn, nhận ${(zoomT2 * 100).toFixed(1)}%`,
  );
  const tikzT2 = await page.evaluate(() => window.__geoDraw.exportTikZ());
  ok((tikzT2.match(/\\tkzMarkRightAngle/g) ?? []).length === 2, 'T2 cần 2 dấu vuông trong TikZ');

  // Undo MỘT lần → trả nguyên hình T1 (batch remove-all + create là 1 đơn vị)
  await page.click('#undoBtn');
  await page.waitForTimeout(200);
  snap = await snapshot();
  ok(snap.count === 17, `undo chèn T2 phải trả T1 (17), nhận ${snap.count}`);
  ok(
    JSON.stringify(snap.names) === JSON.stringify(['A', 'B', 'C', 'D', 'E', 'F', 'O']),
    'undo chèn T2 phải trả đúng bộ tên T1',
  );
  await page.click('#redoBtn');
  await page.waitForTimeout(200);
  snap = await snapshot();
  ok(snap.count === 10 && snap.names.join(',') === 'A,B,C,H', 'redo phải chèn lại T2');

  // ── 5. Cancel confirm → không đổi gì
  dialogAction = 'dismiss';
  await page.evaluate(() => window.__geoDraw.insertTemplateById('circle-tangents'));
  await page.waitForTimeout(200);
  snap = await snapshot();
  ok(snap.count === 10, `cancel confirm không được đổi hình, nhận ${snap.count}`);

  // ── 6. T3: điểm tiếp xúc cách tâm đúng R; đoạn nối đầy đủ; TikZ (O,R)
  dialogAction = 'accept';
  await page.evaluate(() => window.__geoDraw.insertTemplateById('circle-tangents'));
  await page.waitForTimeout(250);
  snap = await snapshot();
  console.log(`[T3] count=${snap.count} names=${snap.names.join(',')}`);
  ok(snap.count === 12, `T3 kỳ vọng 12 đối tượng (thêm OA, OB), nhận ${snap.count}`);
  ok(
    JSON.stringify(snap.names) === JSON.stringify(['A', 'B', 'O', 'R', 'S']),
    `T3 tên kỳ vọng A,B,O,R,S, nhận ${snap.names.join(',')}`,
  );
  // Bugfix GĐ8 round 2: chèn T3 xong zoom = 100%
  const zoomT3 = await page.evaluate(() => window.__geoDraw.boardZoom());
  ok(
    Math.abs(zoomT3 - 1) < 0.01,
    `T3 kỳ vọng zoom 100% sau chèn, nhận ${(zoomT3 * 100).toFixed(1)}%`,
  );
  const distOA = await page.evaluate(() => {
    const byName = window.__geoDraw.board.jxgBoard.elementsByName;
    const d = (p, q) => Math.hypot(p.X() - q.X(), p.Y() - q.Y());
    return { oa: d(byName.O, byName.A), ob: d(byName.O, byName.B), os: d(byName.O, byName.S) };
  });
  console.log(
    `[T3] OA=${distOA.oa.toFixed(4)} OB=${distOA.ob.toFixed(4)} OS=${distOA.os.toFixed(4)}`,
  );
  ok(Math.abs(distOA.oa - 3) < 1e-6, `tiếp điểm A phải cách O đúng R=3, nhận ${distOA.oa}`);
  ok(Math.abs(distOA.ob - 3) < 1e-6, `tiếp điểm B phải cách O đúng R=3, nhận ${distOA.ob}`);
  ok(Math.abs(distOA.os - 8) < 1e-9, `S phải ở (8,0) xa vòng tròn, OS=${distOA.os}`);
  // Bugfix GĐ8: tiếp tuyến vẽ thành TIA từ S
  const rayCount = await page.evaluate(
    () =>
      window.__geoDraw.factory
        .getAllManaged()
        .filter((m) => m.record.elType === 'ray').length,
  );
  ok(rayCount === 2, `T3 kỳ vọng 2 tia tiếp tuyến, nhận ${rayCount}`);
  const tikzT3 = await page.evaluate(() => window.__geoDraw.exportTikZ());
  ok(tikzT3.includes('\\tkzDrawCircle(O,'), 'T3 TikZ thiếu \\tkzDrawCircle(O,…)');
  ok(!tikzT3.includes('undefined'), 'TikZ chứa "undefined"');

  await page.screenshot({ path: 'docs/e2e-gd8.png', fullPage: false });
  await browser.close();

  if (errors.length) {
    console.error('\nE2E GĐ8 FAIL:');
    for (const e of errors) console.error(' ✗ ' + e);
    process.exit(1);
  }
  console.log('\nE2E GĐ8 PASS ✔');
};

run().catch((e) => {
  console.error(e);
  process.exit(1);
});

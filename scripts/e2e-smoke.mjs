import { chromium } from 'playwright';

const BASE = process.env.BASE_URL ?? 'http://localhost:4173/';

const errors = [];
const clickCanvas = async (page, xFrac, yFrac) => {
  const box = await page.locator('#jxgbox').boundingBox();
  await page.mouse.click(box.x + box.width * xFrac, box.y + box.height * yFrac);
};
const moveCanvas = async (page, xFrac, yFrac) => {
  const box = await page.locator('#jxgbox').boundingBox();
  await page.mouse.move(box.x + box.width * xFrac, box.y + box.height * yFrac);
};
const useTool = async (page, keyword) => {
  await page.locator(`#toolGroup .tool-btn[title*="${keyword}"]`).first().click();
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

  // 1. Tool điểm: tạo 3 điểm tự do
  await useTool(page, 'Chọn / Di chuyển');
  await useTool(page, 'Điểm');
  for (const [x, y] of [[0.3, 0.3], [0.6, 0.3], [0.45, 0.65]]) {
    await moveCanvas(page, x, y);
    await clickCanvas(page, x, y);
    await page.waitForTimeout(80);
  }

  let count = await page.locator('#objectCount').textContent();
  console.log('Sau 3 điểm:', count.trim());
  if (!count.includes('3')) errors.push(`Kỳ vọng 3 đối tượng, nhận: ${count}`);

  // 2. Đoạn thẳng nối 2 điểm có sẵn (smart-pick reuse)
  await useTool(page, 'Đoạn thẳng');
  await moveCanvas(page, 0.3, 0.3); await moveCanvas(page, 0.3, 0.3);
  await clickCanvas(page, 0.3, 0.3);
  await moveCanvas(page, 0.6, 0.3);
  await clickCanvas(page, 0.6, 0.3);

  // 3. Đa giác qua các điểm có sẵn + Enter
  await useTool(page, 'Đa giác');
  for (const [x, y] of [[0.6, 0.3], [0.45, 0.65], [0.3, 0.3]]) {
    await moveCanvas(page, x, y);
    await clickCanvas(page, x, y);
  }
  await page.keyboard.press('Enter');

  // 4. Góc 3 bước
  await useTool(page, 'Góc');
  for (const [x, y] of [[0.6, 0.3], [0.3, 0.3], [0.45, 0.65]]) {
    await moveCanvas(page, x, y);
    await clickCanvas(page, x, y);
    await page.waitForTimeout(60);
  }

  // 5. Đường tròn qua 3 điểm
  await useTool(page, 'Đường tròn qua 3 điểm');
  for (const [x, y] of [[0.2, 0.2], [0.8, 0.25], [0.5, 0.85]]) {
    await moveCanvas(page, x, y);
    await clickCanvas(page, x, y);
    await page.waitForTimeout(60);
  }

  // 6. Cung tròn + Esc giữa chừng + hoàn tất lại
  await useTool(page, 'Cung tròn');
  await clickCanvas(page, 0.7, 0.7);
  await page.keyboard.press('Escape');
  await useTool(page, 'Văn bản');
  page.once('dialog', (d) => d.accept('GeoDraw test'));
  await clickCanvas(page, 0.75, 0.15);

  count = await page.locator('#objectCount').textContent();
  console.log('Tổng đối tượng cuối:', count.trim());

  // 7. Nghiệm thu GĐ1: kéo điểm A → mọi đối tượng phụ thuộc chạy theo
  await useTool(page, 'Chọn / Di chuyển');
  const readGeoState = () =>
    page.evaluate(() => {
      const managed = window.__geoDraw.factory.getAllManaged();
      return {
        pts: managed
          .filter((m) => m.record.elType === 'point')
          .map((m) => ({
            name: m.element.getAttribute('name'),
            x: m.element.X(),
            y: m.element.Y(),
            scr: m.element.coords.scrCoords.slice(1),
          })),
        angleValue:
          managed.find((m) => m.record.jxgType === 'angle')?.element.Value() ?? null,
        circleParentScr: (() => {
          const circ = managed.find((m) => m.record.jxgType === 'circumcircle');
          if (!circ) return null;
          const parent = managed.find((m) => m.uid === circ.record.parentIds[0]);
          return parent ? parent.element.coords.scrCoords.slice(1) : null;
        })(),
        radius: managed.find((m) => m.record.jxgType === 'circumcircle')?.element.Radius() ?? null,
      };
    });

  const stateBefore = await readGeoState();
  const ptA = stateBefore.pts.find((p) => p.name === 'A');
  if (!ptA) errors.push('Không tìm thấy điểm A để nghiệm thu kéo-dẫn-đường');

  const boxA = await page.locator('#jxgbox').boundingBox();
  const [ax, ay] = ptA.scr;
  await page.mouse.move(boxA.x + ax, boxA.y + ay);
  await page.mouse.down();
  await page.mouse.move(boxA.x + ax + 70, boxA.y + ay - 40, { steps: 10 });
  await page.mouse.up();
  await page.waitForTimeout(250);

  const stateAfter = await readGeoState();
  const ptAAfter = stateAfter.pts.find((p) => p.name === 'A');
  console.log(
    `Kéo A: (${ptA.x.toFixed(2)}, ${ptA.y.toFixed(2)}) -> (${ptAAfter.x.toFixed(2)}, ${ptAAfter.y.toFixed(2)})` +
      ` | góc ABC: ${stateBefore.angleValue?.toFixed(4)} -> ${stateAfter.angleValue?.toFixed(4)}`,
  );
  if (Math.hypot(ptAAfter.x - ptA.x, ptAAfter.y - ptA.y) < 0.05)
    errors.push('Kéo A không làm điểm A di chuyển');
  if (Math.abs(stateBefore.angleValue - stateAfter.angleValue) < 1e-6)
    errors.push('Góc (phụ thuộc A) không chạy theo khi kéo A');

  // Kéo một điểm cha của đường tròn ngoại tiếp → bán kính phải đổi
  const circParentScr = stateAfter.circleParentScr;
  const radiusBefore = stateAfter.radius;
  if (circParentScr) {
    const [cx, cy] = circParentScr;
    await page.mouse.move(boxA.x + cx, boxA.y + cy);
    await page.mouse.down();
    await page.mouse.move(boxA.x + cx + 50, boxA.y + cy + 30, { steps: 10 });
    await page.mouse.up();
    await page.waitForTimeout(250);
    const radiusAfter = (await readGeoState()).radius;
    console.log(`Kéo điểm cha đường tròn | R: ${radiusBefore.toFixed(2)} -> ${radiusAfter.toFixed(2)}`);
    if (Math.abs(radiusBefore - radiusAfter) < 1e-9)
      errors.push('Đường tròn ngoại tiếp không chạy theo khi kéo điểm cha');
  }

  // 8. Chọn + xóa điểm vừa kéo (kiểm cascade xóa)
  const scrNow = stateAfter.pts.find((p) => p.name === 'A').scr;
  await page.mouse.click(boxA.x + scrNow[0], boxA.y + scrNow[1]);
  await page.keyboard.press('Delete');
  await page.waitForTimeout(200);

  const finalCount = await page.locator('#objectCount').textContent();
  console.log('Sau khi xóa điểm A:', finalCount.trim());
  if (parseInt(finalCount, 10) >= parseInt(count, 10))
    errors.push(`Xóa A không trừ được đối tượng: ${count} -> ${finalCount}`);

  await page.screenshot({ path: 'docs/e2e-smoke.png' });
  await browser.close();

  if (errors.length > 0) {
    console.error('\nLỖI PHÁT HIỆN:');
    for (const e of [...new Set(errors)]) console.error(' -', e);
    process.exit(1);
  }
  console.log('\nSMOKE TEST PASSED - không có lỗi runtime');
};

run().catch((e) => {
  console.error('SMOKE FAILED:', e.message);
  process.exit(1);
});

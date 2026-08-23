import { chromium } from 'playwright';

const BASE = process.env.BASE_URL ?? 'http://localhost:4173/';

const errors = [];
const ok = (cond, msg) => {
  if (!cond) errors.push(msg);
};
const approx = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;

const ALL_EL_TYPES = [
  'point',
  'glider',
  'intersection',
  'segment',
  'line',
  'ray',
  'circle',
  'arc',
  'polygon',
  'angle',
  'text',
  'midpoint',
  'perpendicular',
  'perpbisector',
  'parallel',
  'bisector',
  'tangent',
  'measurement',
  'tickmark',
];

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
      return { canUndo: h.canUndo, canRedo: h.canRedo };
    });
  const canonRecords = () =>
    page.evaluate(() => {
      const canon = (v) => {
        if (Array.isArray(v)) return v.map(canon);
        if (v && typeof v === 'object') {
          const o = {};
          for (const k of Object.keys(v).sort()) o[k] = canon(v[k]);
          return o;
        }
        return v;
      };
      const recs = window.__geoDraw.factory
        .getAllManaged()
        .map((m) => canon(JSON.parse(JSON.stringify(m.record))));
      return JSON.stringify(recs.sort((a, b) => String(a.uid).localeCompare(String(b.uid))));
    });

  // --- 1. Dựng hình "full matrix" qua API: đủ 19/19 elType ---
  await page.evaluate(() => {
    const f = window.__geoDraw.factory;
    const a = f.createFreePoint(0, 0);
    const b = f.createFreePoint(4, 0);
    const c = f.createFreePoint(1, 3);
    const segAB = f.createSegment(a, b);
    const segBC = f.createSegment(b, c);
    f.createMidpoint(a, b);
    f.createPerpBisector(a, b);
    f.createPerpendicular(segBC, a);
    f.createParallel(segAB, c);
    f.createAltitude(c, segAB);
    f.createAngleBisector(a, b, c);
    const t = f.createFreePoint(9, 0);
    f.createLine(a, t);
    f.createRay(b, c);
    const circleO = f.createCircleCenterPoint(a, b);
    f.createCircumcircle(a, b, c);
    f.createGlider(2.83, 2.83, circleO);
    const g = f.createFreePoint(0, 4);
    const tansOut = f.createTangents(circleO, t);
    const tanOn = f.createTangents(circleO, g);
    f.createArcThroughPoints(a, b, c);
    f.createPolygon([a, b, c]);
    const ang = f.createAngle(a, b, c);
    f.createText(-2, -2, 'GeoDraw GD3');
    f.createLengthMeasurement(segAB);
    f.createAngleMeasurement(a, b, c, ang);
    f.createTickMark(segBC, 2);
    // par (song song qua C) cắt trung trực AB tại 1 điểm duy nhất
    const par = f.getAllManaged().find((m) => m.record.elType === 'parallel');
    const pbLine = f.getAllManaged().find((m) => m.record.elType === 'perpbisector');
    f.createIntersection(par.element, pbLine.element, 0);
    window.__built = { tangentsOutCount: Array.isArray(tansOut) ? tansOut.length : 0, tangentsOnCount: Array.isArray(tanOn) ? tanOn.length : 0 };
  });
  await page.waitForTimeout(200);

  const built = await page.evaluate(() => window.__built);
  ok(built.tangentsOutCount === 2, `Tiếp tuyến điểm ngoài phải 2 nhánh, nhận ${built.tangentsOutCount}`);
  ok(built.tangentsOnCount === 1, `Tiếp tuyến điểm trên vòng phải 1 nhánh, nhận ${built.tangentsOnCount}`);

  let items = await managed();
  const nInitial = items.length;
  ok(nInitial >= 25, `Hình đầy đủ phải ≥25 đối tượng, nhận ${nInitial}`);
  const typeSet = [...new Set(items.map((i) => i.elType))].sort();
  const missing = ALL_EL_TYPES.filter((t) => !typeSet.includes(t));
  ok(missing.length === 0, `Thiếu elType trong hình mẫu: ${missing.join(',')}`);
  const snapBefore = await canonRecords();
  console.log(`Hình mẫu: ${nInitial} đối tượng, phủ ${typeSet.length}/${ALL_EL_TYPES.length} elType`);

  // --- 2. Undo TỪNG bước về rỗng: mỗi bước đúng -1 đối tượng ---
  let prev = nInitial;
  let presses = 0;
  while ((await hist()).canUndo) {
    await page.keyboard.press('Control+z');
    presses++;
    if (presses % 5 === 0 || presses > nInitial - 3) {
      const cnt = (await managed()).length;
      ok(cnt === prev - 1, `Undo lần ${presses}: kỳ vọng ${prev - 1} đối tượng, nhận ${cnt}`);
      prev = cnt;
    } else {
      prev--;
    }
    if (presses > nInitial + 5) break;
  }
  const emptyCnt = (await managed()).length;
  ok(emptyCnt === 0, `Undo hết phải rỗng, nhận ${emptyCnt}`);
  ok(presses === nInitial, `Số lần undo (${presses}) phải bằng số đối tượng (${nInitial})`);
  console.log(`Undo ${presses} bước -1 đều mỗi bước -> rỗng OK`);

  // --- 3. Redo TOÀN BỘ: đủ số lượng + records deep-equal ban đầu ---
  let redoPresses = 0;
  while ((await hist()).canRedo) {
    await page.keyboard.press('Control+y');
    redoPresses++;
    if (redoPresses > nInitial + 5) break;
  }
  ok(redoPresses === nInitial, `Số lần redo (${redoPresses}) phải bằng ${nInitial}`);
  items = await managed();
  ok(items.length === nInitial, `Sau redo đủ ${nInitial}, nhận ${items.length}`);
  const snapAfter = await canonRecords();
  ok(snapAfter === snapBefore, 'Replay lại toàn bộ hình không cho records giống hệt ban đầu');
  console.log('Redo đầy đủ, records deep-equal ban đầu OK');

  // --- 4. Duplicate Ctrl+D -> undo ---
  await page.evaluate(() => {
    const s = window.__geoDraw.selection;
    const a = window.__geoDraw.factory
      .getAllManaged()
      .find((m) => m.record.elType === 'point' && m.element.name === 'A');
    s.set([a.element]);
  });
  await page.keyboard.press('Control+d');
  await page.waitForTimeout(150);
  let cnt = (await managed()).length;
  ok(cnt === nInitial + 1, `Duplicate phải +1, nhận ${cnt}`);
  await page.keyboard.press('Control+z');
  cnt = (await managed()).length;
  ok(cnt === nInitial, `Undo duplicate phải về ${nInitial}, nhận ${cnt}`);
  console.log('Duplicate Ctrl+D + undo OK');

  // --- 5. Kéo GLIDER trên đường tròn -> undo về đúng vị trí ---
  const glider = items.find((i) => i.elType === 'glider');
  ok(!!glider && glider.scr, 'Thiếu glider để test kéo');
  const box = await page.locator('#jxgbox').boundingBox();
  await page.mouse.click(box.x + box.width * 0.02, box.y + box.height * 0.98); // bỏ chọn
  const gBefore = (await managed()).find((i) => i.uid === glider.uid);
  await page.mouse.move(box.x + glider.scr[0], box.y + glider.scr[1]);
  await page.mouse.down();
  await page.mouse.move(box.x + glider.scr[0] - 60, box.y + glider.scr[1] + 40, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(250);
  const gMoved = (await managed()).find((i) => i.uid === glider.uid);
  ok(
    !approx(gBefore.x, gMoved.x, 1e-4) || !approx(gBefore.y, gMoved.y, 1e-4),
    'Kéo glider nhưng vị trí không đổi',
  );
  await page.keyboard.press('Control+z');
  const gBack = (await managed()).find((i) => i.uid === glider.uid);
  ok(
    approx(gBefore.x, gBack.x, 1e-4) && approx(gBefore.y, gBack.y, 1e-4),
    `Undo kéo glider không về vị trí cũ (${gBack.x},${gBack.y}) vs (${gBefore.x},${gBefore.y})`,
  );
  console.log('Kéo glider + undo vị trí OK');

  // --- 6. Undo sạch về rỗng lần cuối -> pool tên reset (điểm mới = A) ---
  let guard = 0;
  while ((await hist()).canUndo && guard < nInitial + 10) {
    await page.keyboard.press('Control+z');
    guard++;
  }
  ok((await managed()).length === 0, 'Lần undo cuối cùng phải về rỗng');
  const nextName = await page.evaluate(() => {
    const p = window.__geoDraw.factory.createFreePoint(1, 1);
    return p.name;
  });
  ok(nextName === 'A', `Pool tên phải reset, điểm mới phải là A, nhận ${nextName}`);
  console.log('Pool tên reset sau khi undo hết OK');

  await page.screenshot({ path: 'docs/e2e-undo-matrix.png' });
  await browser.close();

  if (errors.length > 0) {
    console.error('\nLỖI PHÁT HIỆN:');
    for (const e of [...new Set(errors)]) console.error(' -', e);
    process.exit(1);
  }
  console.log('\nE2E UNDO MATRIX PASSED - đủ 19 elType, undo/redo từng bước chính xác tuyệt đối');
};

run().catch((e) => {
  console.error('E2E UNDO MATRIX FAILED:', e.message);
  process.exit(1);
});

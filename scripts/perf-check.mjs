// GĐ5-B0/B1: đo hiệu năng pick() + thao tác chính trên fixture ≥150 đối tượng.
// Dùng: node scripts/perf-check.mjs [--objects=150] [--assert]
//   --objects=N : sinh fixture ~N đối tượng (mặc định 150)
//   --assert    : exit 1 nếu pick p95 ≥ 20ms (trần rộng chống flake, chỉ bắt suy thoái lớn)
import { chromium } from 'playwright';

const BASE = process.env.BASE_URL ?? 'http://localhost:4173/';

const argNum = (name, fallback) => {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  if (!hit) return fallback;
  const v = Number(hit.split('=')[1]);
  return Number.isFinite(v) && v > 0 ? v : fallback;
};

const OBJECTS = argNum('objects', 150);
const ASSERT = process.argv.includes('--assert');
const PICK_LIMIT_MS = 20; // trần assert (p95), không phải mục tiêu nghiệm thu

const pct = (sorted, p) => {
  if (sorted.length === 0) return NaN;
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[Math.max(0, idx)];
};
const stats = (arr) => {
  const s = [...arr].sort((a, b) => a - b);
  return {
    n: s.length,
    p50: pct(s, 50),
    p95: pct(s, 95),
    max: s[s.length - 1],
    avg: s.reduce((a, b) => a + b, 0) / (s.length || 1),
  };
};
const fmt = (v) => `${v.toFixed(2)}ms`;

const run = async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`console: ${msg.text()}`);
  });

  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForSelector('#jxgbox svg');
  await page.waitForTimeout(300);

  // ---- Bước 1: dựng fixture trong page qua __geoDraw.factory ----
  const built = await page.evaluate((target) => {
    const f = window.__geoDraw.factory;
    const W = 12;
    const H = 11.5;
    let rows = 0;
    let cols = 0;
    const addRowSeg = () => {
      const y = rows * 0.5;
      f.createSegment(f.createFreePoint(-0.5, y), f.createFreePoint(W + 0.5, y));
      rows++;
    };
    const addColSeg = () => {
      const x = cols * 0.8;
      f.createSegment(f.createFreePoint(x, -0.5), f.createFreePoint(x, H + 0.5));
      cols++;
    };
    // lưới đoạn ngang/dọc cắt nhau — phần chính; chừa 24 điểm rải + ~15 phụ kiện
    while (f.getAllManaged().length < target - 39 || rows < 4 || cols < 4) {
      addRowSeg();
      addColSeg();
      if (rows > 200 || cols > 200) break;
    }
    // điểm rải trong lưới (nhiễu cho nearestPoint)
    let seed = 42;
    const rnd = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648;
    };
    const scatter = [];
    for (let i = 0; i < 24 && f.getAllManaged().length < target - 15; i++) {
      scatter.push(f.createFreePoint(rnd() * W, rnd() * H));
    }
    // đường tròn + ngoại tiếp
    f.createCircleCenterPoint(scatter[0], scatter[1]);
    f.createFreePoint(9.2, 2.2);
    f.createFreePoint(10.2, 3.6);
    f.createFreePoint(8.4, 3.8);
    f.createCircumcircle(
      f.getAllManaged().at(-3).element,
      f.getAllManaged().at(-2).element,
      f.getAllManaged().at(-1).element,
    );
    // đa giác 6 đỉnh
    const hex = [];
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2;
      hex.push(f.createFreePoint(9.5 + 1.3 * Math.cos(ang), 8.5 + 1.3 * Math.sin(ang)));
    }
    f.createPolygon(hex);
    // vài phép dựng
    f.createMidpoint(hex[0], hex[3]);
    f.createMidpoint(hex[1], hex[4]);
    f.createMidpoint(scatter[2], scatter[3]);
    return {
      total: f.getAllManaged().length,
      rows,
      cols,
      curves: f.getAllManaged().filter((m) =>
        ['segment', 'line', 'ray', 'circle', 'arc', 'polygon'].includes(m.record.elType),
      ).length,
    };
  }, OBJECTS);

  console.log(
    `Fixture: ${built.total} đối tượng (${built.rows} ngang × ${built.cols} dọc, ` +
      `${built.curves} curve/polygon)`,
  );

  // ---- Bước 2: quét lưới vị trí → thống kê pick ----
  await page.evaluate(() => {
    for (let i = 0; i < 30; i++) {
      window.__geoDraw.pickAt(i * 0.41, i * 0.33); // warm-up JIT
    }
  });
  const pickStats = await page.evaluate(() => {
    const gd = window.__geoDraw;
    const box = document.getElementById('jxgbox');
    const w = box.clientWidth;
    const h = box.clientHeight;
    const ms = [];
    let hits = { point: 0, intersection: 0, object: 0, none: 0 };
    for (let iy = 1; iy < 13; iy++) {
      for (let ix = 1; ix < 21; ix++) {
        const world = gd.screenToWorld((ix / 21) * w, (iy / 13) * h);
        const r = gd.pickAt(world.x, world.y);
        ms.push(r.ms);
        if (r.target.startsWith('point')) hits.point++;
        else if (r.target.startsWith('intersection')) hits.intersection++;
        else if (r.target !== 'none') hits.object++;
        else hits.none++;
      }
    }
    return { ms, hits };
  });
  const ps = stats(pickStats.ms);

  // ---- Bước 3: serialize / load / undo ----
  const ioStats = await page.evaluate(() => {
    const gd = window.__geoDraw;
    const timeRun = (fn, times) => {
      const out = [];
      for (let i = 0; i < times; i++) {
        const t0 = performance.now();
        fn();
        out.push(performance.now() - t0);
      }
      return out;
    };
    const json = gd.projectToJson();
    const saveMs = timeRun(() => gd.projectToJson(), 5);
    const loadMs = timeRun(() => gd.loadFromText(json, 'perf'), 3);
    const undoMs = timeRun(() => gd.history.undo(), 3);
    gd.history.redo();
    return { saveMs, loadMs, undoMs, bytes: json.length };
  });

  // ---- Bước 4: kéo điểm 3 giây, thu rAF delta ----
  const dragPt = await page.evaluate(() => {
    const m = window.__geoDraw.factory
      .getAllManaged()
      .find((x) => x.record.elType === 'point' && !x.record.parentIds.length);
    return m.element.coords.scrCoords.slice(1);
  });
  const box = await page.locator('#jxgbox').boundingBox();
  const startX = box.x + dragPt[0];
  const startY = box.y + dragPt[1];
  await page.evaluate(() => {
    window.__rafLog = [];
    window.__rafCollecting = true;
    const loop = (t) => {
      if (!window.__rafCollecting) return;
      window.__rafLog.push(t);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  });
  await page.mouse.move(startX, startY);
  await page.mouse.down();
  const dragSteps = 60;
  for (let i = 1; i <= dragSteps; i++) {
    await page.mouse.move(
      startX + ((i % 2 === 0 ? 1 : -1) * 60 * i) / dragSteps,
      startY - (50 * i) / dragSteps,
      { steps: 2 },
    );
    await page.waitForTimeout(1000 / 60);
  }
  await page.mouse.up();
  const frameDeltas = await page.evaluate(() => {
    window.__rafCollecting = false;
    const log = window.__rafLog;
    const deltas = [];
    for (let i = 1; i < log.length; i++) deltas.push(log[i] - log[i - 1]);
    return deltas;
  });
  const frameStats = stats(frameDeltas);

  await browser.close();

  // ---- Báo cáo ----
  console.log('\n=== KẾT QUẢ PERF-CHECK ===');
  console.log(`Fixture           : ${built.total} đối tượng (${built.curves} curve)`);
  console.log(
    `pick() [${ps.n} mẫu]  : p50=${fmt(ps.p50)} · p95=${fmt(ps.p95)} · max=${fmt(ps.max)} · avg=${fmt(ps.avg)}`,
  );
  console.log(
    `  hit phân bố     : point=${pickStats.hits.point} · giao điểm=${pickStats.hits.intersection} · object=${pickStats.hits.object} · none=${pickStats.hits.none}`,
  );
  console.log(
    `Kéo điểm (rAF)    : p50=${fmt(frameStats.p50)} · p95=${fmt(frameStats.p95)} · max=${fmt(frameStats.max)} (${frameStats.n} frame)`,
  );
  console.log(`projectToJson     : min=${fmt(Math.min(...ioStats.saveMs))} (${ioStats.bytes} bytes)`);
  console.log(`loadFromText      : min=${fmt(Math.min(...ioStats.loadMs))}`);
  console.log(`undo 1 bước       : min=${fmt(Math.min(...ioStats.undoMs))}`);

  if (errors.length > 0) {
    console.error('\nLỖI RUNTIME:');
    for (const e of [...new Set(errors)]) console.error(' -', e);
  }

  if (ASSERT && ps.p95 >= PICK_LIMIT_MS) {
    console.error(`\nASSERT THẤT BẠI: pick p95 ${fmt(ps.p95)} ≥ ${PICK_LIMIT_MS}ms`);
    process.exit(1);
  }
  if (errors.length > 0) process.exit(1);
  console.log('\nPERF-CHECK PASSED');
};

run().catch((e) => {
  console.error('PERF-CHECK FAILED:', e.message);
  process.exit(1);
});

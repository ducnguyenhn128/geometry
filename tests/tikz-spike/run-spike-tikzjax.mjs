import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

// Spike B0: xác minh @rod2ik/tikzjsx CDN biên dịch pure-TikZ trong browser.
const htmlPath = resolve('tests/tikz-spike/spike-tikzjax.html');
const browser = await chromium.launch();
const page = await browser.newPage();
const errors = [];
page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));

await page.goto(pathToFileURL(htmlPath).href, { waitUntil: 'load' });

// TikZJax thay <script type=text/tikz> bằng SVG; wasm ~15MB nên chờ rộng
try {
  await page.waitForSelector('#out svg', { timeout: 120_000 });
} catch {
  console.error('TIMEOUT: không thấy #out svg sau 120s');
}

const result = await page.evaluate(() => {
  const svg = document.querySelector('#out svg');
  const status = document.getElementById('status');
  return {
    hasSvg: !!svg,
    svgTagCount: document.querySelectorAll('#out svg').length,
    viewBox: svg?.getAttribute('viewBox') ?? null,
    statusText: status?.textContent ?? '',
    bodySnippet: document.body.innerHTML.slice(0, 400),
  };
});

console.log(JSON.stringify(result, null, 2));
if (errors.length) console.error('PAGE ERRORS:', errors);
await browser.close();

if (!result.hasSvg || errors.length > 0) {
  console.error('SPIKE TIKZJAX FAILED');
  process.exit(1);
}
console.log('SPIKE TIKZJAX PASSED — CDN 1.5.2 compile pure-TikZ OK');

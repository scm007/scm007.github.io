// End-to-end check of /mccall-dec-2026/. Usage: node tests/mccall.e2e.js [url]
// With no url it serves this repository itself. Exits 1 on the first failure list.
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const fails = [];
const ok = (cond, what) => { console.log((cond ? 'ok    ' : 'FAIL  ') + what); if (!cond) fails.push(what); };

async function check(browser, url, name, opts) {
  const ctx = await browser.newContext(opts), page = await ctx.newPage(), errors = [];
  page.on('console', m => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', e => errors.push(String(e)));
  await page.goto(url, { waitUntil: 'load' });
  for (const img of await page.locator('main img:not(.leaflet-tile)').all()) await img.scrollIntoViewIfNeeded();
  await page.locator('#map').scrollIntoViewIfNeeded();
  await page.waitForFunction(() => [...document.querySelectorAll('.leaflet-tile')].some(t => t.naturalWidth), null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(800);
  const s = await page.evaluate(() => {
    const places = [...document.querySelectorAll('[data-place]')];
    return {
      over: document.documentElement.scrollWidth - innerWidth,
      robots: document.querySelector('meta[name=robots]').content,
      broken: [...document.querySelectorAll('main img:not(.leaflet-tile)')].filter(i => !i.naturalWidth).map(i => i.alt),
      places: places.length, pins: document.querySelectorAll('.pin').length,
      tiles: [...document.querySelectorAll('.leaflet-tile')].filter(t => t.naturalWidth).length,
      wrongPrice: places.filter(p => +p.querySelector('.price').firstChild.textContent.replace(/[$,]/g, '') !== +p.dataset.total).map(p => p.dataset.n),
      noDates: [...document.querySelectorAll('a[href*="airbnb.com"],a[href*="casago.com"],a[href*="donerightmanagement.com"]')]
        .filter(a => !/12-27.*12-30|12%2F27.*12%2F30/.test(a.href)).map(a => a.href),
      small: [...document.querySelectorAll('.btn')].filter(b => b.getBoundingClientRect().height < 44).length,
      text: document.body.innerText,
    };
  });
  ok(s.over <= 0, `${name}: no sideways scroll`);
  ok(/noindex/.test(s.robots), `${name}: hidden from search engines`);
  ok(!s.broken.length, `${name}: every photo loads ${s.broken}`);
  ok(s.places === 18 && s.pins === 18, `${name}: 18 places, 18 pins (${s.places}, ${s.pins})`);
  ok(s.tiles > 0, `${name}: map tiles load`);
  ok(!s.wrongPrice.length, `${name}: shown prices match the checked totals ${s.wrongPrice}`);
  ok(!s.noDates.length, `${name}: booking links carry the dates ${s.noDates}`);
  ok(!s.small, `${name}: buttons are at least 44px tall`);
  ok(!/agent rate|net rate|ratehawk/i.test(s.text), `${name}: no trade-only rates`);
  // The three first pins must be reachable, and a pin must open its place.
  await page.locator('.pin', { hasText: /^1$/ }).first().focus();
  await page.keyboard.press('Enter');
  await page.waitForSelector('.leaflet-popup-content');
  ok(/Aspen Village townhome[\s\S]*\$629\.10/.test(await page.locator('.leaflet-popup-content').innerText()), `${name}: pin 1 opens the townhome`);
  ok(!errors.length, `${name}: no console errors ${errors}`);
  await ctx.close();
}

(async () => {
  let url = process.argv[2], server;
  if (!url) {
    server = http.createServer((q, r) => {
      let f = path.join(root, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html';
      fs.readFile(f, (e, d) => { r.writeHead(e ? 404 : 200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); r.end(d || ''); });
    });
    await new Promise(d => server.listen(0, d));
    url = `http://localhost:${server.address().port}/mccall-dec-2026/`;
  }
  const browser = await chromium.launch();
  await Promise.all([
    check(browser, url, 'phone', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }),
    check(browser, url, 'small phone', { viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true, colorScheme: 'dark' }),
    check(browser, url, 'desktop', { viewport: { width: 1280, height: 900 } }),
  ]).catch(e => { fails.push(e.message); console.log('FAIL  ' + e.message); });
  await browser.close(); server && server.close();
  console.log(fails.length ? `\n${fails.length} failed` : '\nall passed'); process.exit(fails.length ? 1 : 0);
})();

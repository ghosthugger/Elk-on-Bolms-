import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { openPage, shutdown, waitForGame } from './harness.mjs';

after(shutdown);

test('the harness reports missing local scripts but not blocked external requests', async t => {
  const { page, errors, base, close } = await openPage();
  t.after(close);
  await page.goto(`${base}version.txt`);
  await assert.rejects(page.evaluate(() => fetch('https://service.invalid/external.js')));
  assert.equal(await page.evaluate(async () => (await fetch('missing-required.js')).status), 404);
  assert.deepEqual(errors, [`HTTP 404 ${base}missing-required.js`]);
});

async function loader(t) {
  const { page, errors, base, close } = await openPage();
  t.after(close);
  const requests = [];
  page.on('request', request => {
    if (request.url().startsWith(base)) requests.push(request.url().slice(base.length));
  });
  const url = `${base}index.html?test=1&mp=off`;
  return { page, errors, base, requests, load: () => page.goto(url, { waitUntil: 'commit' }) };
}

test('index loads the current build into the entry page', async t => {
  const { page, errors, requests, load } = await loader(t);
  const version = await readFile(new URL('../version.txt', import.meta.url), 'utf8');
  await load();
  await waitForGame(page);
  assert.equal(new URL(page.url()).pathname, '/index.html');
  assert.match(requests[1], /^version\.txt\?t=\d+$/);
  assert.equal(requests[2], `game.html?v=${encodeURIComponent(version.trim())}`);
  assert.ok(await page.isVisible('#go'));
  assert.deepEqual(errors, []);
});

for (const failure of ['404', 'offline']) {
  test(`index uses a timestamp when version lookup fails (${failure})`, async t => {
    const { page, errors, base, requests, load } = await loader(t);
    await page.addInitScript(() => { Date.now = () => 1700000000000; });
    await page.route(`${base}version.txt*`, route => failure === '404' ? route.fulfill({ status: 404 }) : route.abort());
    // The full build is exercised above. Here only the fallback URL and document replacement matter.
    await page.route(`${base}game.html*`, route => route.fulfill({ contentType: 'text/html', body: '<p id="build">Ready</p>' }));
    await load();
    await page.locator('#build').waitFor();
    assert.equal(requests[2], 'game.html?v=1700000000000');
    const reason = failure === '404' ? 'HTTP 404' : 'net::ERR_FAILED';
    assert.deepEqual(errors, [`${reason} ${base}version.txt?t=1700000000000`]);
  });
}

test('a missing game download reports the local error and offers a direct link', async t => {
  const { page, errors, base, requests, load } = await loader(t);
  await page.route(`${base}game.html*`, route => route.fulfill({ status: 404 }));
  await load();
  const link = page.locator('#s a');
  await link.waitFor();
  assert.equal(await link.getAttribute('href'), 'game.html');
  assert.match(await page.textContent('#s'), /Kunde inte ladda/);
  assert.deepEqual(errors, [`HTTP 404 ${base}${requests[2]}`]);
});

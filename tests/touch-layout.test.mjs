// The phone screens: the Coronet race HUD fits a phone, and the pause menu
// speaks touch instead of talking about a mouse that isn't there.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { openGame, shutdown } from './harness.mjs';

after(shutdown);

async function startRace(g) {
  const c = await g.call('coronet');
  await g.call('teleport', c.x + 20, c.z, -Math.PI / 2);
  await g.seconds(0.5);
  await g.call('teleport', c.x + 5, c.z, -Math.PI / 2);
  await g.seconds(0.5);
  assert.equal((await g.state()).asking, true, 'the start card is up');
  await g.page.evaluate(() => { [...document.querySelectorAll('button')].find(b => /kasta/i.test(b.textContent))?.click(); });
  await g.until(s => s.minigame === 'race', 'the race to start');
  await g.step(20, 1 / 60, true);
}

test('phone: the pause menu speaks touch and the Coronet race screen fits the screen', async () => {
  const g = await openGame({ phone: true });
  try {
    await g.start();
    await g.seconds(2);

    // 1. Pause menu speaks touch, not mouse
    await g.page.evaluate(() => document.getElementById('pause-btn').click());
    await g.page.waitForTimeout(500);
    const t = await g.page.evaluate(() => ({
      note: document.getElementById('pause-note').textContent,
      sens: document.getElementById('sens-label').textContent,
    }));
    assert.ok(!/mus/i.test(t.note), `the pause note mentions a mouse on a touch screen: ${t.note}`);
    assert.ok(!/klicka/i.test(t.note), `the pause note says "click" on a touch screen: ${t.note}`);
    assert.match(t.note, /Fortsätt/, 'the pause note still points at the continue button');
    assert.equal(t.sens, 'Pekkänslighet', 'the sensitivity row is labelled for touch');
    await g.page.evaluate(() => [...document.querySelectorAll('#pause button')].find(b => /Fortsätt/i.test(b.textContent)).click());

    // 2. Coronet race HUD fits phone & narrow viewports without overlapping controls
    await startRace(g);
    for (const vp of [{ width: 390, height: 760 }, { width: 320, height: 568 }, { width: 667, height: 375 }, { width: 640, height: 480 }]) {
      await g.page.setViewportSize(vp);
      await g.step(2, 1 / 60, true);
      const hud = await g.page.evaluate(() => {
        const vp = { w: innerWidth, h: innerHeight };
        const box = el => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, text: el.textContent }; };
        const q = s => document.querySelector(s);
        const hits = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
        const home = box(q('#race-hud .home')), top = box(q('#race-hud .top')), spd = box(q('#race-hud .spd')), arrow = box(q('#race-hud .arrow'));
        const keys = box(q('#race-hud .keys')), wheel = box(q('#race-hud .wheel')), levers = box(q('#race-hud .levers'));
        return {
          vp, home, top, spd, arrow, keys, wheel, levers,
          labels: [...document.querySelectorAll('#race-hud .lev b')].map(box),
          homeTop: hits(home, top), topSpd: hits(top, spd), homeSpd: hits(home, spd), topArrow: hits(top, arrow),
          keysWheel: hits(keys, wheel), keysLevers: hits(keys, levers), wheelLevers: hits(wheel, levers),
        };
      });
      const tag = `${vp.width}x${vp.height}`;
      const inside = b => b.x >= -0.5 && b.y >= -0.5 && b.x + b.w <= hud.vp.w + 0.5 && b.y + b.h <= hud.vp.h + 0.5;
      assert.ok(hud.keys.w > 0 && hud.keys.h > 0, `${tag}: touch help is visible`);
      assert.ok(inside(hud.keys), `${tag}: the help bar is cut off the screen: ${JSON.stringify(hud.keys)}`);
      assert.ok(inside(hud.wheel), `${tag}: steering wheel fits the screen`);
      assert.ok(inside(hud.levers), `${tag}: throttles fit the screen`);
      assert.ok(!/Q\/Z|W\/S/.test(hud.keys.text), `${tag}: keyboard hints on a touch screen: ${hud.keys.text}`);
      assert.match(hud.keys.text, /ratt|reglag/i, `${tag}: the touch help says how to steer`);
      assert.ok(!hud.homeTop, `${tag}: the back button and the start banner overlap`);
      assert.ok(!hud.topSpd, `${tag}: the speed panel and the start banner overlap`);
      assert.ok(!hud.homeSpd, `${tag}: the back button and the speed panel overlap`);
      assert.ok(!hud.topArrow, `${tag}: the start banner and the guiding arrow overlap`);
      assert.ok(!hud.keysWheel, `${tag}: touch help overlaps steering wheel`);
      assert.ok(!hud.keysLevers, `${tag}: touch help overlaps throttles`);
      assert.ok(!hud.wheelLevers, `${tag}: steering wheel overlaps throttles`);
      for (const l of hud.labels) assert.ok(inside(l), `${tag}: the ${l.text} label is cut off the screen`);
    }
    // 3. Lever hit zones match visible Babord (20..64), both (64..86), Styrbord (86..130)
    await g.page.setViewportSize({ width: 320, height: 568 });
    const levBox = await g.page.locator('#rh-levers').boundingBox();
    for (const [rx, wantL, wantR] of [[62, true, false], [75, true, true], [88, false, true]]) {
      await g.page.evaluate(() => { window.__race.state.thrL = 0; window.__race.state.thrR = 0; });
      await g.page.mouse.move(levBox.x + rx, levBox.y + 40);
      await g.page.mouse.down();
      await g.page.mouse.up();
      const thr = await g.page.evaluate(() => ({ L: window.__race.state.thrL, R: window.__race.state.thrR }));
      assert.equal(thr.L > 0.2, wantL, `rx=${rx}: thrL=${thr.L}`);
      assert.equal(thr.R > 0.2, wantR, `rx=${rx}: thrR=${thr.R}`);
    }
    assert.deepEqual(g.errors, [], 'JavaScript errors');
  } finally { await g.close(); }
});

test('desktop: the pause menu default copy still mentions the mouse pointer', () => {
  const shell = readFileSync(new URL('../src/shell.html', import.meta.url), 'utf8');
  const note = shell.match(/<p id="pause-note">([^<]+)<\/p>/);
  const sens = shell.match(/<span id="sens-label">([^<]+)<\/span>/);
  assert.ok(note && /Muspekaren/.test(note[1]), 'the desktop note still explains the freed mouse pointer');
  assert.equal(sens && sens[1], 'Muskänslighet', 'the desktop row is still called mouse sensitivity');
});

test('phone held sideways: the big map fills the height, the touch buttons step aside and Skip-Bo fits', async () => {
  const g = await openGame({ phone: true });
  try {
    await g.start();
    const vp = { width: 760, height: 390 };
    await g.page.setViewportSize(vp);
    await g.step(2, 1 / 60, true);
    // The steering hint covers neither the touch buttons nor the prompt at an entrance
    const free = () => g.page.evaluate(() => {
      const r = s => document.querySelector(s).getBoundingClientRect(), a = r('#touch-hint'), prox = document.getElementById('guide-prox');
      prox.hidden = false; prox.textContent = 'Altandörren — Gå in i Urbans fågelrum';
      const over = b => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
      const out = ['#bash', '#bellow', '#zoom', '#pause-btn', '#guide-prox'].filter(s => over(r(s)));
      prox.hidden = true;
      return out;
    });
    assert.deepEqual(await free(), [], 'sideways');
    for (const width of [390, 360, 320]) for (const spacing of ['', '1.8px']) {   // wider letters, as in the fonts of some phones
      await g.page.setViewportSize({ width, height: 700 });
      await g.page.evaluate(s => { document.body.style.letterSpacing = s; }, spacing);
      assert.deepEqual(await free(), [], `${width} px${spacing && ', wide letters'}`);
    }
    await g.page.evaluate(() => { document.body.style.letterSpacing = ''; });
    await g.page.setViewportSize(vp);
    const hint = await g.page.evaluate(() => getComputedStyle(document.getElementById('touch-hint')).backgroundColor);
    assert.ok(!/^(transparent|rgba\(.*, 0\))$/.test(hint), 'the steering hint has a background, to be read on snow');

    await g.page.evaluate(() => { document.exitFullscreen?.().catch(() => {}); });
    await g.page.locator('#mm').tap();
    await g.step(2, 1 / 60, true);
    const map = await g.page.evaluate(() => {
      const mm = document.getElementById('mm'), r = mm.getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width, h: r.height, shape: mm.width / mm.height / (mm.clientWidth / mm.clientHeight),
        buttons: getComputedStyle(document.getElementById('jump')).visibility };
    });
    await g.shot('map-landscape');
    // The map leaves room for the stars, the chip of the place you follow and the warnings
    const clear = () => g.page.evaluate(() => {
      const r = s => document.querySelector(s).getBoundingClientRect(), m = r('#mm'), out = [];
      const wp = document.getElementById('guide-wp'), stack = document.getElementById('warn-stack'), box = document.getElementById('arrest-box');
      const was = wp.hidden, text = wp.textContent;
      wp.hidden = false; wp.textContent = 'Mål: Kantarellplockning vid Haganäs · 1234 m NV  ✕'; box.classList.add('on');
      document.getElementById('chase-status').classList.add('on');
      for (const s of ['#stars', '#guide-wp', '#keys-bar', '#chase-status']) {
        const b = r(s);
        if (b.width && m.left < b.right - 1 && b.left < m.right - 1 && m.top < b.bottom - 1 && b.top < m.bottom - 1 && getComputedStyle(document.querySelector(s)).visibility !== 'hidden') out.push(s);
      }
      if (r('#mm').bottom > innerHeight) out.push('below the screen');
      const z = +getComputedStyle(stack).zIndex, zm = +getComputedStyle(document.querySelector('.hud-right')).zIndex;
      if (z <= zm) out.push('warnings under the map');
      wp.hidden = was; wp.textContent = text; box.classList.remove('on');
      document.getElementById('chase-status').classList.remove('on');
      return out;
    });
    assert.deepEqual(await clear(), []);
    // A tap on a name opens its card
    const name = await g.page.evaluate(() => {
      const mm = document.getElementById('mm'), mx = mm.getContext('2d'), fill = mx.fillText; let at = null;
      mx.fillText = (t, x, y) => { if (t === 'Coronetracet') at = [x + mx.measureText(t).width * 0.7, y]; fill.call(mx, t, x, y); };
      window.__test.step(6, 1 / 60, true);
      delete mx.fillText;
      return at && { x: at[0] * mm.clientWidth / mm.width, y: at[1] * mm.clientHeight / mm.height };
    });
    assert.ok(name, 'the race has its name on the map');
    await g.page.locator('#mm').tap({ position: name });
    assert.equal((await g.call('guide')).mapTip, 'race');
    await g.page.keyboard.press('Escape');
    // The same in a low computer window, and an upright phone
    await g.page.evaluate(() => document.body.classList.remove('touch'));
    for (const size of [{ width: 960, height: 540 }, { width: 800, height: 420 }]) {
      await g.page.setViewportSize(size); await g.step(2, 1 / 60, true);
      assert.deepEqual(await clear(), [], `${size.width}x${size.height}`);
    }
    await g.page.evaluate(() => document.body.classList.add('touch'));
    await g.page.setViewportSize({ width: 390, height: 760 }); await g.step(2, 1 / 60, true);
    assert.deepEqual((await clear()).filter(s => s.startsWith('warn')), [], 'upright');
    // With a KAOS score and the police after the elk, everything beside and above the map keeps apart and on one line
    // (also with wider letters, as in the fonts of some phones)
    for (const wide of [false, true]) for (const [width, height, touch] of [[568, 320, 1], [667, 375, 1], [740, 360, 1], [844, 390, 1], [960, 540, 0], [1280, 600, 0]]) {
      await g.page.evaluate(t => document.body.classList.toggle('touch', !!t), touch);
      await g.page.evaluate(w => { document.getElementById('chase-lbl').style.letterSpacing = document.querySelector('.hud').style.letterSpacing = w ? '0.8px' : ''; }, wide);
      await g.page.setViewportSize({ width, height }); await g.step(2, 1 / 60, true);
      const crowded = await g.page.evaluate(() => {
        const $ = id => document.getElementById(id), out = [], was = [$('chaos-val').textContent, $('tm').textContent, $('chase-lbl').textContent];
        $('chaos-pill').classList.add('on'); $('chase-status').className = 'on evading';
        $('chaos-val').textContent = '1250'; $('tm').textContent = '62:15'; $('chase-lbl').textContent = 'GRANNARNA HÅLLER UTKIK…';
        if ($('chase-lbl').scrollWidth > $('chase-lbl').clientWidth) out.push('the police message is cut off');
        const parts = ['.hud', '#chaos-pill', '.bars', '#guide-btn', '#stars', '#chase-status', '#mm'].map(s => [s, document.querySelector(s).getBoundingClientRect()]);
        parts.forEach(([s, a], i) => {
          if (a.left < 0 || a.top < 0 || a.right > innerWidth || a.bottom > innerHeight) out.push(`${s} outside the screen`);
          if (s !== '.bars' && s !== '#mm' && a.height > 44) out.push(`${s} is ${Math.round(a.height)} px high`);
          for (const [q, b] of parts.slice(i + 1)) if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) out.push(`${s} on ${q}`);
        });
        $('chaos-pill').classList.remove('on'); $('chase-status').className = '';
        [$('chaos-val').textContent, $('tm').textContent, $('chase-lbl').textContent] = was;
        return out;
      });
      assert.deepEqual(crowded, [], `${width}x${height}${wide ? ', wide letters' : ''}`);
    }
    await g.page.evaluate(() => { document.getElementById('chase-lbl').style.letterSpacing = document.querySelector('.hud').style.letterSpacing = ''; });
    await g.page.evaluate(() => document.body.classList.add('touch'));
    await g.page.setViewportSize(vp); await g.step(2, 1 / 60, true);
    assert.ok(map.h > 300 && map.w > 460, `the big map is ${Math.round(map.w)}x${Math.round(map.h)} on ${vp.width}x${vp.height}`);
    assert.ok(map.x >= 0 && map.y >= 0 && map.x + map.w <= vp.width && map.y + map.h <= vp.height, 'and inside the screen');
    assert.ok(Math.abs(map.shape - 1) < 0.02, `the picture is not stretched (${map.shape})`);
    assert.equal(map.buttons, 'hidden', 'no touch buttons stick out from under it');
    await g.page.keyboard.press('Escape');

    await g.page.evaluate(() => window.__skipbo.start());
    await g.page.locator('#sb-overbox [data-n="10"]').tap();
    await g.page.waitForTimeout(300);
    const board = await g.page.evaluate(() => {
      const el = document.getElementById('skipbo'), b = s => document.querySelector(s).getBoundingClientRect().bottom;
      return { scroll: el.scrollHeight, hand: b('#skipbo .hand'), help: b('#sb-help'), parts: [...document.getElementById('sb-board').children].map(c => [c.id || c.className, Math.round(c.getBoundingClientRect().height)]) };
    });
    await g.shot('skipbo-landscape');
    console.log('#', JSON.stringify(board));
    assert.ok(board.hand <= vp.height, `the hand is cut off at ${board.hand}`);
    assert.ok(board.help <= vp.height, `the help line ends at ${board.help}`);
  } finally { await g.close(); }
});

test('small phones: buttons, map, prompts, the drive and the bird contest keep apart', async () => {
  const g = await openGame({ phone: true });
  // which of these visible things cover each other or stick out of the screen
  const crowded = sels => g.page.evaluate(sels => {
    const out = [], parts = sels.map(s => [s, document.querySelector(s)]).filter(([, e]) => e?.getClientRects().length).map(([s, e]) => [s, e.getBoundingClientRect()]);
    parts.forEach(([s, a], i) => {
      if (a.left < 0 || a.top < 0 || a.right > innerWidth || a.bottom > innerHeight) out.push(`${s} outside the screen`);
      for (const [q, b] of parts.slice(i + 1)) if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) out.push(`${s} on ${q}`);
    });
    return out;
  }, sels);
  const buttons = ['#jump', '#bash', '#bellow', '#zoom', '#pause-btn'], low = [[568, 320], [667, 375], [844, 390]], upright = [[320, 568], [360, 640], [390, 760]];
  const each = async (sizes, sels, what) => {
    for (const [width, height] of sizes) {
      await g.page.setViewportSize({ width, height }); await g.step(1);
      if (sels.includes('#guide-prox')) await g.page.evaluate(() => {   // the game hides them again when it runs
        const prox = document.getElementById('guide-prox'), wp = document.getElementById('guide-wp');
        prox.hidden = false; prox.textContent = 'Altandörren — Gå in i Urbans fågelrum';
        wp.hidden = false; wp.textContent = 'Mål: Kantarellplockning vid Haganäs · 1234 m NV  ✕';
      });
      for (const s of sels) assert.ok(await g.page.evaluate(s => document.querySelector(s).getClientRects().length, s), `${s} is on the screen, ${what}, ${width}x${height}`);
      assert.deepEqual(await crowded(sels), [], `${what}, ${width}x${height}`);
    }
  };
  try {
    await g.start();
    await each([...low, ...upright], ['.hud', '.bars', '#guide-btn', '#stars', '#mm', '#guide-prox', ...buttons], 'walking');
    for (const spacing of ['', '1.8px']) {   // wider letters, as in the fonts of some phones
      await g.page.evaluate(s => { for (const id of ['guide-wp', 'guide-prox']) document.getElementById(id).style.letterSpacing = s; }, spacing);
      await each(low, ['#guide-wp', '#guide-prox', '#mm', ...buttons], `the place you follow${spacing && ', wide letters'}`);
    }
    await g.page.evaluate(() => { document.getElementById('guide-prox').hidden = true; window.__mtb.invite(() => {}); });
    await each([...low, ...upright], ['#mtb-ask', '#mm', '#stars', ...buttons], "Oskar's question");
    await g.page.evaluate(() => [...document.querySelectorAll('#mtb-ask button')].pop().click());

    // the big map: never stretched, and it stays on the island
    await g.page.setViewportSize({ width: 520, height: 490 });
    await g.page.locator('#mm').tap(); await g.step(1);
    const shape = await g.page.evaluate(() => { const m = document.getElementById('mm'); return m.width / m.height / (m.clientWidth / m.clientHeight); });
    assert.ok(Math.abs(shape - 1) < 0.02, `the map is stretched in a nearly square window (${shape.toFixed(2)})`);
    const left = await g.page.evaluate(() => {
      const m = document.getElementById('mm'), r = m.getBoundingClientRect(), mx = m.getContext('2d'), y = r.top + r.height * 0.3;
      const send = (type, x) => m.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 7, clientX: x, clientY: y }));
      for (let i = 0; i < 60; i++) { send('pointerdown', r.left + 20); send('pointermove', r.right - 20); send('pointerup', r.right - 20); }
      const draw = mx.drawImage; let from = null;
      mx.drawImage = (img, sx, sy, sw, ...rest) => { from = (sx + sw / 2) / img.naturalWidth; draw.call(mx, img, sx, sy, sw, ...rest); };
      window.__test.step(1, 1 / 60, true);
      delete mx.drawImage;
      return from;
    });
    assert.ok(left > -0.01, `the middle of the map is ${(-left * 100).toFixed(0)}% of its width outside it`);
    await g.page.keyboard.press('Escape');

    // the bird contest sideways: the answers lie below the eyepiece
    await g.page.setViewportSize({ width: 667, height: 375 });
    await g.page.evaluate(() => window.__birds.showRoom());
    await g.page.evaluate(() => { [...document.querySelectorAll('button')].find(b => /altanen/i.test(b.textContent) && b.getClientRects().length).click(); });
    for (let i = 0; i < 60 && !await g.page.evaluate(() => window.__birds.st.bird); i++) { await g.page.waitForTimeout(100); await g.step(1); }
    const eye = await g.page.evaluate(() => ({ bottom: window.__birds.st.cy + window.__birds.st.holeH / 2, answers: document.getElementById('bd-opts').getBoundingClientRect().top }));
    assert.ok(eye.answers > eye.bottom, `the answers begin ${(eye.bottom - eye.answers).toFixed(0)} px up in the eyepiece`);
    await g.page.evaluate(() => document.getElementById('bd-quit').click());

    // the track in Värnamo on the narrowest phone
    await g.page.evaluate(() => window.__mtb.start(() => {}));
    await g.until(s => s.minigame === 'mtb', 'the drive');
    await g.page.evaluate(() => window.__mtb._go('trail'));
    await each(upright, ['.home', '.top', '.spd', '#mh-l', '#mh-r', '#mh-b', '#mh-j'].map(s => '#mtb-hud ' + s), 'the SM track');
    // 3, 2, 1 stands clear of what Oskar says meanwhile, on both tracks, also in a font with wider letters
    const wide = await g.page.addStyleTag({ content: '#msg{letter-spacing:1px}' });
    for (const [track, text] of [['trail', 'Oskar: "Svarta SM-banan! Den är teknisk, så bromsa före de skarpa kurvorna. Och hoppa i hoppen, då får vi se om älgar kan göra backflip!"'],
      ['pump', 'Oskar: "På pumptracken trampar man inte. Tryck ner i nedförslutet efter varje vall och i doseringarna, och släpp upp i uppförslutet. Tre varv!"']]) {
      for (const [width, height] of [...low, ...upright, [360, 560], [375, 600]]) {
        await g.page.setViewportSize({ width, height });
        const seen = await g.page.evaluate(([track, text]) => {
          window.__mtb._go(track); window.__test.step(1);
          const m = document.getElementById('msg'), big = document.getElementById('mh-big'), r = document.createRange();
          m.textContent = text; m.classList.add('on'); r.selectNodeContents(big);
          m.getBoundingClientRect(); m.getAnimations().forEach(a => a.finish());   // its size also glides when the window changes: measure where it ends
          const a = m.getBoundingClientRect(), b = r.getBoundingClientRect();
          return { text: big.textContent, gap: Math.round(b.top - a.bottom), left: Math.round(innerHeight - b.bottom) };
        }, [track, text]);
        assert.equal(seen.text, '3');
        assert.ok(seen.gap >= 0 && seen.left >= 0, `${track}, ${width}x${height}: the countdown is ${-seen.gap} px up in the message, ${seen.left} px from the bottom`);
      }
    }
    await wide.evaluate(el => el.remove());
    await g.page.evaluate(() => window.__mtb.exit());
    await g.until(s => !s.minigame, 'the drive home');

    // Skip-Bo sideways: all of the help is on the smallest screen
    await g.page.evaluate(() => { window.__skipbo.start([0, 9]); document.querySelector('#sb-overbox [data-n="10"]').click(); });
    await each(low, ['#sb-help'], 'Skip-Bo');
    await g.page.evaluate(() => window.__skipbo.exit());

    // the Coronet: the button home is free, and nothing covers the time at the finish
    await startRace(g);
    await each([...low, ...upright], ['#race-hud .home', '#race-hud .top', '#race-hud .spd'], 'the race');
    const shown = await g.page.evaluate(() => {
      const st = window.__race.race, boat = window.__race.state, G = window.__race.GATES[0], m = document.getElementById('msg');
      const seen = () => getComputedStyle(m).display;
      window.__test.step(240);
      st.started = true; st.gate = 0; st.time = 130; boat.x = G[0] + 3; boat.z = G[1] + 3;
      const before = seen();
      window.__test.step(2);
      const finish = [document.getElementById('rh-panel').style.display, seen()];
      document.getElementById('rh-again').click();
      return { before, finish, again: seen() };
    });
    assert.deepEqual(shown, { before: 'block', finish: ['block', 'none'], again: 'block' });
    assert.deepEqual(g.errors, []);
  } finally {
    await g.close();
  }
});

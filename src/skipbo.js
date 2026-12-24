// Minigame: Skip-Bo at the kitchen table in house 10 (Åsa and Oskar's house) with Alva and Jonathan.
// Rules: 162 cards (12 x 1-12 and 18 Skip-Bo wild cards). Each player has a stock pile (top card face up), a hand
// filled up to 5 at the start of each turn, and 4 discard piles. Up to 4 shared building piles go 1 -> 12 (a Skip-Bo
// card can be any number); a pile reaching 12 is cleared and later shuffled back into the draw pile. Play as much as
// you like; playing out the whole hand gives 5 new cards. The turn ends when you put a hand card on one of your
// discard piles. First to empty the stock pile wins.
const SKIPBO = (() => {
  function create(o) {
    const { say, onExit } = o;
    const timers = createActivityTimers();
    let returnSpot;
    const WILD = 0;
    let G = null, active = false, sel = null, busy = false, stockSize = 15;

    // ---------- DOM ----------
    const root = document.createElement('div');
    root.id = 'skipbo';
    root.innerHTML = `
<style>
#skipbo{position:fixed;inset:0;z-index:55;display:none;font-family:system-ui,-apple-system,Segoe UI,sans-serif;color:#fff;
  background:radial-gradient(ellipse at 50% 40%,#9a6b3f 0%,#7a5230 55%,#4b301a 100%);overflow:auto;-webkit-user-select:none;user-select:none}
#skipbo .wrap{--cw:min(13vw,62px);--cs:min(8.5vw,38px);max-width:760px;margin:0 auto;padding:10px 10px 2px;display:flex;flex-direction:column;gap:8px;min-height:100%;box-sizing:border-box}
#skipbo .bar{display:flex;align-items:center;justify-content:space-between;gap:8px}
#skipbo h1{font-size:18px;margin:0;font-weight:800;letter-spacing:.3px}
#skipbo h1 small{font-weight:500;opacity:.8;font-size:12px;display:block}
#skipbo button{border:0;border-radius:10px;padding:9px 12px;font-weight:700;font-size:13px;background:#2f4d2a;color:#fff}
#skipbo button.y{background:#ffd23a;color:#222}
body.touch #skipbo button{min-height:44px}
#skipbo .opps{display:grid;grid-template-columns:1fr 1fr;gap:8px}
#skipbo .opp{background:rgba(0,0,0,.22);border-radius:12px;padding:7px 8px}
#skipbo .opp.turn{box-shadow:0 0 0 3px #ffd23a}
#skipbo .who{font-weight:800;font-size:13px;display:flex;justify-content:space-between;margin-bottom:4px}
#skipbo .who span{font-weight:500;opacity:.85}
#skipbo .row{display:flex;gap:5px;align-items:flex-end;flex-wrap:nowrap}
#skipbo .lbl{font-size:10px;opacity:.8;text-align:center;margin-top:2px}
#skipbo .sbc{width:var(--cw);height:calc(var(--cw)*1.42);border-radius:8px;background:#fff;color:#222;position:relative;display:flex;align-items:center;justify-content:center;
  font-weight:900;font-size:calc(var(--cw)*.5);box-shadow:0 2px 0 rgba(0,0,0,.35),0 3px 8px rgba(0,0,0,.25);border:2px solid #fff;box-sizing:border-box;flex:none}
#skipbo .sbc.c1{color:#1f5fc9}#skipbo .sbc.c2{color:#1f9a3c}#skipbo .sbc.c3{color:#d1264f}
#skipbo .sbc .mini{position:absolute;top:3px;left:5px;font-size:calc(var(--cw)*.2)}
#skipbo .sbc.w{background:linear-gradient(135deg,#ff8a00,#ffcc00);color:#fff;font-size:calc(var(--cw)*.19);text-align:center;line-height:1.05;text-shadow:0 1px 2px rgba(0,0,0,.4)}
#skipbo .sbc.back{background:repeating-linear-gradient(45deg,#c62828 0 6px,#e53935 6px 12px);border-color:#fff}
#skipbo .sbc.empty{background:rgba(255,255,255,.08);border:2px dashed rgba(255,255,255,.35);box-shadow:none;color:rgba(255,255,255,.5);font-size:calc(var(--cw)*.22)}
#skipbo .sbc.sel{transform:translateY(-8px);border-color:#ffd23a;box-shadow:0 0 0 3px #ffd23a,0 6px 12px rgba(0,0,0,.35)}
#skipbo .sbc.ok{box-shadow:0 0 0 3px #7CFC00,0 3px 8px rgba(0,0,0,.25);cursor:pointer}
#skipbo .sbc .cnt{position:absolute;bottom:-4px;right:-7px;background:#222;color:#fff;border-radius:10px;font-size:11px;padding:1px 6px;font-weight:700}
#skipbo .sbc .nx{position:absolute;bottom:3px;left:0;right:0;text-align:center;font-size:10px;color:#555;font-weight:700}
#skipbo .opp .sbc{--cw:var(--cs)}
#skipbo .opp .sbc.w{font-size:max(9px,calc(var(--cw)*.28));line-height:1}
@media (max-width:560px){#skipbo .opps{grid-template-columns:1fr}#skipbo .opp{display:flex;align-items:center;gap:8px}#skipbo .opp .who{flex-direction:column;margin:0;min-width:84px}}
#skipbo .mid{background:rgba(0,0,0,.18);border-radius:14px;padding:8px;display:flex;gap:8px;justify-content:center;align-items:flex-end}
#skipbo .talk{min-height:38px;background:rgba(255,255,255,.95);color:#222;border-radius:12px;padding:8px 12px;font-size:14px;font-weight:600}
#skipbo .me{background:rgba(0,0,0,.22);border-radius:14px;padding:8px}
#skipbo .me.turn{box-shadow:0 0 0 3px #ffd23a}
#skipbo .hand{display:flex;gap:6px;justify-content:center;margin-top:8px;min-height:calc(var(--cw)*1.42 + 8px)}
#skipbo .help{font-size:12px;opacity:.85;text-align:center}
#skipbo .over{position:fixed;inset:0;background:rgba(0,0,0,.55);display:none;align-items:center;justify-content:center;z-index:56}
#skipbo .over div{background:#fff;color:#222;border-radius:16px;padding:20px 22px;text-align:center;max-width:320px}
#skipbo .over button{margin:6px 4px 0}
@media (min-width:561px) and (max-height:540px){
  /* a phone held sideways: the opponents and the talk to the left, the piles and your own cards to the right */
  #skipbo .wrap{--cw:clamp(38px,12.5vh,60px);--cs:clamp(28px,9vh,38px);padding:4px 8px;gap:4px 8px;display:grid;
    grid-template:"bar bar" auto "opps mid" auto "opps me" auto "talk me" 1fr "help help" auto / minmax(0,1fr) minmax(0,1.15fr);align-content:start}
  #skipbo .bar{grid-area:bar}#skipbo .opps{grid-area:opps;grid-template-columns:1fr;align-content:start}
  #skipbo .mid{grid-area:mid}#skipbo .talk{grid-area:talk;align-self:end}#skipbo .me{grid-area:me}#skipbo .help{grid-area:help;font-size:11px}
  #skipbo .opp,#skipbo .mid,#skipbo .me{padding:4px 6px}
  #skipbo .talk{min-height:0;padding:4px 8px}
  #skipbo .hand{margin-top:4px;min-height:calc(var(--cw)*1.42)}
}
@media (min-width:561px) and (max-height:340px){
  #skipbo .wrap{--cw:34px;row-gap:3px}#skipbo .help{font-size:10px;line-height:1.2}
}
</style>
<div class="wrap" id="sb-board">
  <div class="bar"><h1>Skip-Bo i köket<small>Hjärtstorp · med Alva och Jonathan</small></h1><button id="sb-exit">⟵ Tillbaka till Bolmsö</button></div>
  <div class="opps" id="sb-opps"></div>
  <div class="mid" id="sb-mid"></div>
  <div class="talk" id="sb-talk"></div>
  <div class="me" id="sb-me"></div>
  <div class="help" id="sb-help"></div>
</div>
<div class="over" id="sb-over"><div id="sb-overbox"></div></div>`;
    document.body.appendChild(root);
    const $ = id => document.getElementById(id);
    function showOverlay(show) {
      $('sb-board').inert = show;
      $('sb-over').style.display = show ? 'flex' : 'none';
    }

    // ---------- cards ----------
    function newDeck() {
      const d = [];
      for (let k = 0; k < 12; k++) for (let v = 1; v <= 12; v++) d.push(v);
      for (let k = 0; k < 18; k++) d.push(WILD);
      return shuffleDeck(d);
    }
    const top = a => a.length ? a[a.length - 1] : null;
    const need = p => p.length + 1;                       // next value a building pile wants
    const fits = (c, p) => c === WILD || c === need(p);
    function draw() {
      if (!G.deck.length) { G.deck = shuffleDeck(G.done); G.done = []; }
      return G.deck.pop();
    }
    function fillHand(P) { while (P.hand.length < 5) { const c = draw(); if (c === undefined) break; P.hand.push(c); } }

    function deal(n) {
      timers.clear();
      stockSize = n;
      G = { deck: newDeck(), done: [], build: [[], [], [], []], orig: [[], [], [], []], turn: 0, over: false,
        P: [{ name: 'Du (älgen)', me: true }, { name: 'Alva' }, { name: 'Jonathan' }].map(p => Object.assign(p, { stock: [], hand: [], disc: [[], [], [], []] })) };
      for (let k = 0; k < n; k++) for (const P of G.P) P.stock.push(G.deck.pop());
      G.P.forEach(fillHand);
      sel = null;
      startTurn();
    }

    // ---------- moves ----------
    // src: {k:'hand', i} | {k:'stock'} | {k:'disc', i}
    function cardOf(P, s) { return s.k === 'hand' ? P.hand[s.i] : s.k === 'stock' ? top(P.stock) : top(P.disc[s.i]); }
    function take(P, s) { return s.k === 'hand' ? P.hand.splice(s.i, 1)[0] : s.k === 'stock' ? P.stock.pop() : P.disc[s.i].pop(); }
    function playTo(P, s, b) {
      const c = take(P, s), pile = G.build[b];
      pile.push(c === WILD ? need(pile) : c);
      G.orig[b].push(c);
      const done = pile.length === 12;
      if (done) { G.done.push(...G.orig[b]); G.build[b] = []; G.orig[b] = []; }   // the Skip-Bo cards go back as Skip-Bo cards
      if (P.hand.length === 0 && !G.over) fillHand(P);
      if (P.stock.length === 0) { G.over = true; finish(P); }
      return { c, done };
    }
    function discard(P, i, d) { P.disc[d].push(P.hand.splice(i, 1)[0]); }

    function startTurn() {
      const P = G.P[G.turn];
      fillHand(P);
      sel = null;
      busy = !P.me;
      render();
      if (!P.me) { talk(P.name, pick(['Min tur!', 'Nu är det jag.', 'Då ska vi se…'])); timers.after(() => aiTurn(P), 900); }
      else {
        const tips = ['Din tur, älgen!', 'Kör, älgen! Vad har du för kort?', 'Din tur! Glöm inte att slänga ett kort sist.'];
        talk(G.P[1 + Math.floor(Math.random() * 2)].name, tips[Math.floor(Math.random() * tips.length)]);
      }
    }
    function endTurn() {
      if (G.over) return;
      G.turn = (G.turn + 1) % 3;
      startTurn();
    }

    // ---------- the other players ----------
    const LINES = {
      Alva: { wild: ['Skip-Bo!', 'Ha! Skip-Bo-kort!', 'Joker, tack!'], stock: ['Ett till från högen!', 'Yes, ner med den!', 'Snart är jag klar!'], close: ['Bara {n} kort kvar för mig!', 'Akta er, {n} kort kvar!'],
        mine: ['Snyggt, älgen!', 'Va? Hur hade du den?', 'Duktig älg!'], win: 'Jag vann! Ska vi köra en till?', lose: 'Nämen! Grattis älgen, det där var snyggt.' },
      Jonathan: { wild: ['Skip-Bo, baby!', 'Skip-Bo! Haha!', 'Sorry, Skip-Bo!'], stock: ['Ner med den!', 'Där satt den!', 'Smidigt!'], close: ['{n} kvar, nu jäklar!', 'Jag har bara {n} kort kvar!'],
        mine: ['Okej, det var bra!', 'Älgen kan ju spela!', 'Hörru, nu får du lugna dig!'], win: 'Jaaa! Jonathan vinner!', lose: 'Nej men! Slagen av en älg. Revansch?' },
    };
    const pick = a => a[Math.floor(Math.random() * a.length)];
    function talk(who, line) { $('sb-talk').innerHTML = `<b>${who}:</b> ${line}`; }

    function aiTurn(P) {
      if (!active || G.over) return;
      const steps = [];
      // plan one move at a time so each one is shown
      const move = aiMove(P);
      if (move) {
        const c = cardOf(P, move.s), r = playTo(P, move.s, move.b);
        const L = LINES[P.name];
        if (move.s.k === 'stock') talk(P.name, P.stock.length && P.stock.length <= 3 ? pick(L.close).replace('{n}', P.stock.length) : pick(L.stock));
        else if (c === WILD) talk(P.name, pick(L.wild));
        if (r.done) talk(P.name, 'Tolv! Den högen är klar.');
        render();
        if (G.over) return;
        timers.after(() => aiTurn(P), 750);
        return;
      }
      // no more useful plays: discard and end the turn
      const [i, d] = aiDiscard(P);
      discard(P, i, d);
      render();
      timers.after(endTurn, 650);
    }
    // what can be played: list of {s, c}
    function sources(P) {
      const out = [];
      if (P.stock.length) out.push({ s: { k: 'stock' }, c: top(P.stock) });
      P.disc.forEach((d, i) => { if (d.length) out.push({ s: { k: 'disc', i }, c: top(d) }); });
      P.hand.forEach((c, i) => out.push({ s: { k: 'hand', i }, c }));
      return out;
    }
    function aiMove(P) {
      const S = sources(P), st = top(P.stock);
      // 1. the stock card, if it fits anywhere (a wild stock card goes where the next player can least use it)
      for (let b = 0; b < 4; b++) if (st !== null && fits(st, G.build[b])) return { s: { k: 'stock' }, b };
      // 2. build a pile toward the stock card: a number card (discard piles first, then hand) that is the next value
      //    on a pile still below the stock card; a wild only if it makes the stock card playable right away
      if (st !== null && st !== WILD) {
        for (const pass of ['disc', 'hand']) for (let b = 0; b < 4; b++) {
          const n = need(G.build[b]);
          if (n > st) continue;
          const src = S.find(x => x.s.k === pass && x.c === n && x.c !== WILD);
          if (src) return { s: src.s, b };
        }
        for (let b = 0; b < 4; b++) if (need(G.build[b]) === st - 1) { const w = S.find(x => x.s.k !== 'stock' && x.c === WILD); if (w) return { s: w.s, b }; }
      }
      // 3. clear the hand / discard piles with plain number cards that fit (keeps the hand moving), not past the stock card
      for (const pass of ['disc', 'hand']) for (let b = 0; b < 4; b++) {
        const n = need(G.build[b]);
        const src = S.find(x => x.s.k === pass && x.c === n && (st === null || st === WILD || n !== st - 1 || pass === 'hand'));
        if (src && (n < 12 || Math.random() < 0.7)) return { s: src.s, b };
      }
      return null;
    }
    function aiDiscard(P) {
      // prefer a number card: same as a pile top, or one below it (descending runs), else an empty pile, else the highest card on the highest pile
      const idx = P.hand.map((c, i) => i).sort((a, b) => (P.hand[a] === WILD) - (P.hand[b] === WILD) || P.hand[b] - P.hand[a]);
      for (const i of idx) {
        const c = P.hand[i]; if (c === WILD) continue;
        for (let d = 0; d < 4; d++) { const t = top(P.disc[d]); if (t !== null && t !== WILD && (t === c || t === c + 1)) return [i, d]; }
      }
      const e = P.disc.findIndex(d => !d.length);
      if (e >= 0) return [idx[0], e];
      let best = 0; P.disc.forEach((d, k) => { if ((top(d) || 0) > (top(P.disc[best]) || 0)) best = k; });
      return [idx[0], best];
    }

    function finish(P) {
      const me = P.me;
      if (me) o.onComplete?.();
      timers.after(() => {
        const who = me ? pick(['Alva', 'Jonathan']) : P.name;
        talk(who, me ? LINES[who].lose : LINES[who].win);
        $('sb-overbox').innerHTML = `<h2 style="margin:0 0 6px">${me ? 'Du vann!' : P.name + ' vann!'}</h2>
          <p style="margin:0 0 10px">${me ? 'Älgen blev av med sin Skip-Bo-hög först. Alva och Jonathan vill ha revansch.' : 'Bättre lycka nästa gång, korten blandas om.'}</p>
          <button class="y" id="sb-again">Spela igen</button><button id="sb-leave">Tillbaka till Bolmsö</button>`;
        showOverlay(true); CHOICES.mark($('sb-overbox'));
        $('sb-again').onclick = () => { showOverlay(false); deal(stockSize); };
        $('sb-leave').onclick = () => exit();
      }, 500);
    }

    // ---------- rendering ----------
    const cls = c => c === WILD ? 'w' : c <= 4 ? 'c1' : c <= 8 ? 'c2' : 'c3';
    function cardHTML(c, extra = '', attrs = '', inner = '') {
      if (c === null || c === undefined) return `<div class="sbc empty ${extra}" ${attrs}>${inner}</div>`;
      if (c === WILD) return `<div class="sbc w ${extra}" ${attrs}>SKIP<br>BO${inner}</div>`;
      return `<div class="sbc ${cls(c)} ${extra}" ${attrs}><span class="mini">${c}</span>${c}${inner}</div>`;
    }
    function validTargets() {
      if (!sel || !G || G.over || G.P[G.turn].me !== true || busy) return { build: [], disc: [] };
      const P = G.P[0], c = cardOf(P, sel);
      return { build: [0, 1, 2, 3].filter(b => fits(c, G.build[b])), disc: sel.k === 'hand' ? [0, 1, 2, 3] : [] };
    }
    function render() {
      if (!G) return;
      const myTurn = G.P[G.turn].me && !busy && !G.over;
      // opponents
      $('sb-opps').innerHTML = G.P.slice(1).map((P, k) => `
        <div class="opp ${G.turn === k + 1 ? 'turn' : ''}"><div class="who">${P.name}<span>${P.hand.length} kort på hand</span></div>
          <div class="row">${cardHTML(top(P.stock), '', '', `<span class="cnt">${P.stock.length}</span>`)}<div style="width:6px"></div>
          ${P.disc.map(d => cardHTML(top(d), '', '', d.length > 1 ? `<span class="cnt">${d.length}</span>` : '')).join('')}</div></div>`).join('');
      // centre
      const T = validTargets();
      $('sb-mid').innerHTML = `<div>${`<div class="sbc back"><span class="cnt">${G.deck.length}</span></div>`}<div class="lbl">Dragbunt</div></div>
        ${G.build.map((p, b) => `<div>${cardHTML(p.length ? p[p.length - 1] : null, T.build.includes(b) ? 'ok' : '', `data-b="${b}"`, p.length ? `<span class="nx">→ ${need(p)}</span>` : '1')}<div class="lbl">Hög ${b + 1}</div></div>`).join('')}`;
      // me
      const P = G.P[0];
      const isSel = s => sel && sel.k === s.k && sel.i === s.i;
      $('sb-me').className = 'me' + (myTurn ? ' turn' : '');
      $('sb-me').innerHTML = `<div class="row" style="justify-content:center">
          <div>${cardHTML(top(P.stock), isSel({ k: 'stock' }) ? 'sel' : '', 'data-src="stock"', `<span class="cnt">${P.stock.length}</span>`)}<div class="lbl">Din Skip-Bo-hög</div></div><div style="width:12px"></div>
          ${P.disc.map((d, i) => `<div>${cardHTML(top(d), (isSel({ k: 'disc', i }) ? 'sel ' : '') + (T.disc.includes(i) ? 'ok' : ''), `data-d="${i}"`, d.length > 1 ? `<span class="cnt">${d.length}</span>` : '')}<div class="lbl">Slänghög ${i + 1}</div></div>`).join('')}
        </div>
        <div class="hand">${P.hand.map((c, i) => cardHTML(c, isSel({ k: 'hand', i }) ? 'sel' : '', `data-h="${i}"`)).join('')}</div>`;
      $('sb-help').textContent = G.over ? '' : !myTurn ? `${G.P[G.turn].name} spelar…` : sel ? (sel.k === 'hand' ? 'Tryck på en grön hög för att lägga kortet, eller på en av dina slänghögar för att slänga och avsluta turen.' : 'Tryck på en grön bygghög.') :
        'Tryck på ett kort (din Skip-Bo-hög, ett handkort eller översta kortet i en slänghög) och sedan där det ska läggas. Skip-Bo-korten är jokrar. Avsluta turen genom att slänga ett handkort.';
    }

    root.addEventListener('click', e => {
      if (!G || G.over || busy || !G.P[G.turn].me) return;
      const el = e.target.closest('[data-h],[data-src],[data-d],[data-b]');
      if (!el) return;
      const P = G.P[0];
      if (el.dataset.b !== undefined) {
        if (!sel) return;
        const b = +el.dataset.b, c = cardOf(P, sel);
        if (!fits(c, G.build[b])) { talk('Jonathan', 'Den passar inte där, högen vill ha en ' + need(G.build[b]) + '.'); return; }
        const fromStock = sel.k === 'stock';
        const r = playTo(P, sel, b); sel = null;
        if (fromStock && !G.over) { const who = pick(['Alva', 'Jonathan']); talk(who, pick(LINES[who].mine)); }
        else if (r.done) talk('Alva', 'Tolv! Den högen är klar.');
        render();
        return;
      }
      if (el.dataset.d !== undefined) {
        const d = +el.dataset.d;
        if (sel && sel.k === 'hand') { discard(P, sel.i, d); sel = null; busy = true; render(); timers.after(endTurn, 400); return; }
        if (P.disc[d].length) { sel = isSame(sel, { k: 'disc', i: d }) ? null : { k: 'disc', i: d }; render(); }
        return;
      }
      if (el.dataset.src === 'stock') { if (P.stock.length) { sel = isSame(sel, { k: 'stock' }) ? null : { k: 'stock' }; render(); } return; }
      if (el.dataset.h !== undefined) { const i = +el.dataset.h; sel = isSame(sel, { k: 'hand', i }) ? null : { k: 'hand', i }; render(); }
    });
    const isSame = (a, b) => a && b && a.k === b.k && a.i === b.i;

    function chooseLength() {
      $('sb-overbox').innerHTML = `<h2 style="margin:0 0 6px">Skip-Bo?</h2>
        <p style="margin:0 0 10px">Alva: "Ska vi köra Skip-Bo? Jag blandar!"<br>Jonathan: "Älgen börjar, det är bara rättvist."</p>
        <p style="margin:0 0 4px;font-size:13px">Antal kort i varje Skip-Bo-hög:</p>
        <button class="y" data-n="10">Kort (10)</button><button class="y" data-n="20">Normal (20)</button><button class="y" data-n="30">Långt (30)</button><button id="sb-not">Inte nu</button>`;
      showOverlay(true); CHOICES.mark($('sb-overbox'), { esc: true });
      $('sb-not').onclick = () => exit();
      $('sb-overbox').querySelectorAll('[data-n]').forEach(b => { b.onclick = () => { for (const id of ['sb-opps', 'sb-mid', 'sb-me']) $(id).style.visibility = ''; showOverlay(false); deal(+b.dataset.n); }; });
    }
    function start(back) {
      returnSpot = back;
      active = true; root.style.display = 'block';
      if (document.pointerLockElement) document.exitPointerLock();   // the cards are played with the mouse
      talk('Alva', 'Hej älgen! Kom och sätt dig, vi spelar Skip-Bo.');
      G = null; $('sb-opps').innerHTML = ''; $('sb-mid').innerHTML = ''; $('sb-me').innerHTML = ''; $('sb-help').textContent = '';
      for (const id of ['sb-opps', 'sb-mid', 'sb-me']) $(id).style.visibility = 'hidden';   // the empty board stays hidden behind the invitation card
      chooseLength();
    }
    function reset() {
      timers.clear(); returnSpot = null;
      active = false; root.style.display = 'none'; showOverlay(false); G = null;
      for (const id of ['sb-opps', 'sb-mid', 'sb-me']) $(id).style.visibility = '';
    }
    function exit() {
      const back = returnSpot;
      reset();
      onExit?.(back);
    }
    $('sb-exit').onclick = () => exit();
    return { start, exit, reset, get active() { return active; } };
  }
  return { create };
})();

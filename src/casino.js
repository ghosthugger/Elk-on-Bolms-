// Ladcasinot, inside the southern end of Urban's barn.
const CASINO = (() => {
  const tau = 2 * Math.PI;
  const wheel = [0,32,15,19,4,21,2,25,17,34,6,27,13,36,11,30,8,23,10,5,24,16,33,1,20,14,31,9,22,18,29,7,28,12,35,3,26];
  const sectors = [20,1,18,4,13,6,10,15,2,17,3,19,7,16,8,11,14,9,12,5];
  const red = n => wheel.indexOf(n) % 2 === 1;
  const bets = ['Rött', 'Svart', 'Jämnt', 'Udda', '1–18', '19–36', 'Grön nolla', 'Eget nummer'];
  function payout(n, bet, exact) {
    if (bet >= 6) return n === (bet === 6 ? 0 : exact) ? 36 : 0;
    return n && [red(n), !red(n), n % 2 === 0, n % 2 === 1, n <= 18, n > 18][bet] ? 2 : 0;
  }
  function hit(x, y) {
    const r = Math.hypot(x, y);
    const n = sectors[Math.round(Math.atan2(x, -y) * 20 / tau + 20) % 20];
    if (r > 170) return { points: 0, label: 'Bom!' };
    if (r <= 6.35) return { points: 50, label: 'Mitt i prick!' };
    if (r <= 15.9) return { points: 25, label: 'Yttre mitten' };
    const times = r >= 162 ? 2 : r >= 99 && r <= 107 ? 3 : 1;
    return { points: times * n, label: ['', '', 'Dubbel ', 'Trippel '][times] + n };
  }

  // Both boards use a 420-unit square with the first sector pointing up.
  function disc(ctx, x, y, radius, color) {
    ctx.beginPath(); ctx.arc(x, y, radius, 0, tau);
    ctx.fillStyle = color; ctx.fill();
  }
  function board(canvas, darts, angle = 0, bounce = 0) {
    const ctx = canvas.getContext('2d');
    ctx.setTransform(2, 0, 0, 2, 420, 420);
    ctx.clearRect(-210, -210, 420, 420);
    ctx.rotate(angle);
    const list = darts ? sectors : wheel, arc = tau / list.length;
    disc(ctx, 0, 0, 207, '#c59859');
    disc(ctx, 0, 0, 201, '#241c19');
    ctx.font = 'bold ' + (darts ? 19 : 16) + 'px system-ui';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    list.forEach((n, i) => {
      const band = (inner, outer, color) => {
        ctx.beginPath();
        ctx.arc(0, 0, outer, -Math.PI / 2 - arc / 2, -Math.PI / 2 + arc / 2);
        ctx.arc(0, 0, inner, -Math.PI / 2 + arc / 2, -Math.PI / 2 - arc / 2, true);
        ctx.closePath(); ctx.fillStyle = color; ctx.fill();
        ctx.lineWidth = 0.8; ctx.strokeStyle = '#e9cf9e'; ctx.stroke();
      };
      if (darts) {
        const color = i % 2 ? '#14895b' : '#c33430';
        band(0, 170, i % 2 ? '#ffebc5' : '#201b18');
        band(162, 170, color); band(99, 107, color);
      } else {
        band(114, 195, !n ? '#108157' : red(n) ? '#b52728' : '#19191b');
        band(114, 150, '#150f0e66');
      }
      ctx.fillStyle = '#fff8df'; ctx.fillText(n, 0, darts ? -185 : -173);
      ctx.rotate(arc);
    });
    if (darts) {
      disc(ctx, 0, 0, 15.9, '#13885a'); disc(ctx, 0, 0, 6.35, '#d43530');
    } else {
      for (const [r, c] of [[113,'#daa957'],[108,'#653323'],[92,'#412319'],[48,'#c38b43'],[38,'#6c361c'],[18,'#ffde87']]) disc(ctx, 0, 0, r, c);
      ctx.rotate(-angle - bounce * tau * 2);
      const y = -132 - 45 * bounce - 12 * bounce * Math.abs(Math.sin(32 * bounce));
      disc(ctx, 2, y + 3, 10, '#0008'); disc(ctx, 0, y, 9, '#fff3ce'); disc(ctx, -3, y - 3, 4, '#fff');
    }
  }

  function create(door, askStart, onExit, onWin, onEnter) {
    const root = document.createElement('div');
    root.id = 'casino';
    root.dataset.ckScope = '';
    root.innerHTML = `<style>
      #casino{position:fixed;inset:0;z-index:65;color:#fff4d8;text-align:center;display:none;
        background:radial-gradient(ellipse at 50% 0%,#ffb54866,transparent 58%),repeating-linear-gradient(90deg,#351d12,#57301c 8px,#412416 76px,#21120c 79px);
        font:16px/1.35 system-ui;overflow:auto;overscroll-behavior:contain}
      #casino header{display:flex;align-items:center;justify-content:space-between;gap:6px;position:sticky;top:0;z-index:1;
        background:#28150ff7;border-bottom:1px solid #aa8046;padding:8px max(8px,env(safe-area-inset-right)) 8px max(8px,env(safe-area-inset-left))}
      #casino strong{color:#ffda8b;font-variant-numeric:tabular-nums}
      #casino section{width:min(94%,690px);margin:clamp(10px,4vh,46px) auto;padding:clamp(10px,3vw,26px);
        background:radial-gradient(ellipse at top,#23634d,#10362e);border:4px double #d0a259;border-radius:22px;box-shadow:0 6px 0 #31170f,0 12px 30px #12080488}
      #casino h2{font:700 clamp(25px,4vw,36px) Georgia,serif;color:#ffdf9f;margin:6px 0 12px}
      #casino p{margin:10px 0}
      #casino button,#casino select{cursor:pointer;min-height:45px;padding:8px 12px;max-width:100%;border:1px solid #deb779;
        border-radius:9px;color:#351f11;background:#ffe4ae;font:700 15px system-ui;box-shadow:0 3px #8e5726}
      #casino button:disabled{opacity:.55;cursor:default}
      #casino button:enabled:hover{background:#ffcf74}
      #casino header button,#casino .back{background:#402b20;color:#fff4d8;font-size:14px}
      #casino button:enabled:hover{color:#32190d}
      #casino nav{display:flex;justify-content:center;align-items:center;flex-wrap:wrap;gap:10px;margin:12px auto 4px}
      #casino .menu{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));max-width:470px}
      #casino .menu button{min-height:76px;font-size:17px}
      #casino .risk{background:#903728;color:#fff3dc}
      #casino canvas{display:block;width:min(100%,47vh,370px);margin:auto;height:auto}
      #casino .layout{display:grid;grid-template-columns:1fr 1fr;align-items:center;gap:12px}
      #casino .playing-card{display:inline-grid;place-items:center;width:clamp(37px,7vw,54px);height:clamp(54px,10vw,74px);margin:3px;
        background:#fff6e2;color:#241e19;border-radius:5px;font:bold clamp(16px,4vw,20px) Georgia;box-shadow:0 3px #0005}
      #casino .red{color:#a62320}
      #casino .hidden{background:repeating-linear-gradient(45deg,#70352c,#70352c 3px,#903e30 4px,#903e30 7px);border:2px solid #efdeb8}
      #casino .track{height:28px;position:relative;background:linear-gradient(to right,#833828 35%,#9ddb73 35% 65%,#833828 65%);border:2px solid #e6b968;border-radius:8px;margin:22px 4px}
      #casino .track i{position:absolute;background:white;width:5px;top:-6px;bottom:-6px;box-shadow:0 1px 5px #000}
      @media(max-height:680px){
        #casino section{margin:10px auto;padding:10px}
        #casino h2{font-size:25px;margin:4px 0 8px}
        #casino p{margin:6px 0}
        #casino .playing-card{height:48px}
        #casino nav{margin:8px auto 4px}
      }
      @media(max-width:600px){#casino .layout{display:block}#casino canvas{width:min(100%,34vh)}
        #casino .menu button{padding:5px;font-size:15px}#casino header{font-size:14px}}
    </style><header><button>⟵ Tillbaka till Bolmsö</button><strong></strong></header><section></section>`;
    document.body.appendChild(root);
    const panel = root.querySelector('section'), balance = root.querySelector('strong');
    for (const ev of ['pointerdown','mousedown','touchstart','touchend','click']) root.addEventListener(ev, e => e.stopPropagation());
    root.querySelector('button').onclick = leave;
    let tab, treebux, armed, robbed, cooldown, spin, darts, hand, raid, last, stake, bet, exact;
    function reset() {
      root.style.display = 'none';
      tab = spin = darts = hand = raid = last = null;
      treebux = 500; armed = true; robbed = cooldown = bet = 0; exact = 17; stake = 25;
    }
    reset();
    function approach(elk, dt) {
      if (!door) return;
      cooldown = Math.max(0, cooldown - dt);
      const dx = door.x - elk.x, dz = door.z - elk.z;
      if (Math.hypot(dx, dz) > 6) armed = true;
      const depth = dx * door.ux + dz * door.uz;
      if (!armed || depth <= 0 || depth >= 2.6 || Math.abs(dx * door.uz - dz * door.ux) >= 1.25 ||
          Math.cos(elk.h - door.h) <= 0.5) return;
      armed = false;
      askStart({ title: 'Ladcasinot i Hjärtstorp', text: 'Det lyser i ladan. Vill du kliva in och spela om Treebux?',
        onYes: () => { root.style.display = 'block'; lobby(); onEnter?.(); } });
    }
    function exit(message = 'Ute på gården igen. Välkommen tillbaka!') {
      if (root.contains(document.activeElement)) document.activeElement.blur();
      root.style.display = 'none';
      tab = spin = darts = hand = raid = null;
      onExit(door, message);
    }
    function money() { balance.textContent = treebux + ' Treebux'; }
    function show(title, content) {
      money();
      panel.innerHTML = '<h2>' + title + '</h2>' + content;
      root.scrollTop = 0;
    }
    function button(label, fn, cls = '', disabled = false) {
      const b = document.createElement('button');
      b.textContent = label; b.onclick = fn; b.className = cls; b.disabled = disabled;
      panel.querySelector('nav').appendChild(b);
      return b;
    }
    function choices(back = true, refill = true) {
      if (!treebux && refill) button('Hämta 100 Treebux ur husets skål', () => { treebux = 100; lobby(); });
      if (back) button('Till spelhallen', lobby, 'back');
      CHOICES.mark(panel);
    }
    function lobby() {
      tab = 'lobby'; spin = darts = hand = raid = null;
      const left = Math.ceil(cooldown);
      show('Ladcasinot', '<p>HJÄRTSTORP ❖ BOLMSÖ</p><p>Välkommen, älgen! Vad vill du göra?</p><nav class="menu"></nav>' +
        (left ? '<p>Kassaskåpet fylls på om ' + left + (left === 1 ? ' sekund' : ' sekunder') + ' ute på ön.</p>' : ''));
      button('Roulette', () => roulette());
      button('Pilkastning', () => dartRoom());
      button('Poker', () => poker());
      button('Råna casinot!', () => heist(0), 'risk', cooldown > 0);
      choices(false);
    }
    function wager() { return stake === 'all' ? treebux : Math.min(stake, treebux); }
    function stakes() {
      const list = [10,25,50,100,'all'].filter(n => n === 'all' || n < treebux);
      button('Insats: ' + (treebux > 0 && wager() === treebux ? 'All-in · ' : '') + wager() + ' TB', () => {
        stake = list[(list.indexOf(wager() === treebux ? 'all' : stake) + 1) % list.length];
        if (tab === 'roulette') roulette(); else dartRoom();
      }, '', !treebux);
    }
    const canvas = '<canvas width="840" height="840"></canvas>';
    function roulette(message = 'Välj insats och vad du vill spela på.') {
      tab = 'roulette';
      show('Roulette', '<div class="layout">' + canvas + '<div><strong>' + message + '</strong><nav></nav></div></div>');
      const face = panel.querySelector('canvas');
      board(face, false, last === null ? 0 : -tau * wheel.indexOf(last) / 37);
      button('Snurra', () => {
        const amount = wager();
        treebux -= amount; money();
        spin = { face, amount, n: Math.floor(Math.random() * 37), t: 0 };
        panel.querySelector('nav').innerHTML = '';
        panel.querySelector('strong').textContent = 'Kulan rullar…';
      }, '', !treebux);
      stakes();
      button(bets[bet] + ' · ' + (bet < 6 ? 2 : 36) + '×', () => {
        show('Vad satsar du på?', '<nav class="menu"></nav>');
        bets.forEach((name, i) => button(name + (i < 6 ? ' · 2×' : ' · 36×'), () => { bet = i; roulette(); }));
        choices(true, false);
      });
      if (bet === 7) {
        const select = document.createElement('select');
        select.setAttribute('aria-label', 'Eget nummer');
        for (let i = 0; i <= 36; i++) select.add(new Option(i, i, false, i === exact));
        select.onchange = () => { exact = Number(select.value); select.blur(); };
        panel.querySelector('nav').appendChild(select);
      }
      choices();
    }
    function roll(dt) {
      const { face, n, amount } = spin;
      const t = Math.min(1, (spin.t += dt) / 1.65);
      const start = last === null ? 0 : -wheel.indexOf(last) / 37;
      board(face, false, tau * (start + (3 - wheel.indexOf(n) / 37 - start) * (1 - (1 - t) ** 3)), (1 - t) ** 2);
      if (t < 1) return;
      const prize = amount * payout(n, bet, exact);
      if (prize >= 4 * amount) onWin?.();
      treebux += prize; last = n; spin = null;
      roulette(n + (n === 0 ? ' grönt' : red(n) ? ' rött' : ' svart') + '! ' +
        (prize ? 'Du får ' + prize + ' TB.' : 'Du förlorade ' + amount + ' TB.'));
    }

    function dartRoom(message = 'Tre pilar. Hur stadig är klöven?') {
      tab = 'darts';
      show('Pilkastning', '<div class="layout">' + canvas + '<div><strong>' + message +
        '</strong><p>60 p ger 1,5× · 90 p ger 2,5×<br>120 p ger 4× insatsen.</p><nav></nav></div></div>');
      const face = panel.querySelector('canvas');
      board(face, true);
      if (darts && darts.shots.length === 3) drawDarts();
      button(darts ? 'Spela igen' : 'Börja kasta', () => {
        const amount = wager();
        treebux -= amount; money();
        const bg = face.cloneNode();
        board(bg, true);
        darts = { amount, bg, t: 0, shots: [], total: 0, x: 0, y: 0 };
        panel.querySelector('nav').innerHTML = '';
        panel.querySelector('strong').textContent = 'Tryck på tavlan eller kasta när siktet ligger rätt.';
        face.style.cursor = 'crosshair';
        face.onclick = e => {
          const rect = face.getBoundingClientRect();
          throwDart((e.clientX - rect.left) * 420 / rect.width - 210, (e.clientY - rect.top) * 420 / rect.height - 210);
        };
        button('Kasta pil', () => throwDart(darts.x, darts.y));
        choices(true, false);
        drawDarts();
      }, '', !treebux);
      stakes(); choices();
    }
    function drawDarts() {
      const d = darts, ctx = panel.querySelector('canvas').getContext('2d');
      ctx.setTransform(2, 0, 0, 2, 420, 420);
      ctx.drawImage(d.bg, -210, -210, 420, 420);
      for (const { x, y } of d.shots) {
        disc(ctx, x, y, 5, '#141410');
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 13, y - 25);
        ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.stroke();
        disc(ctx, x + 13, y - 25, 6, '#55c8ff');
      }
      if (d.shots.length === 3) return;
      d.x = 115 * Math.sin(d.t * 2.4); d.y = 107 * Math.sin(d.t * 3.6);
      ctx.strokeStyle = '#ffdd40'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(d.x, d.y, 13, 0, tau); ctx.stroke();
      ctx.fillStyle = '#ffdd40'; ctx.fillRect(d.x - 19, d.y - 1, 38, 2); ctx.fillRect(d.x - 1, d.y - 19, 2, 38);
    }
    function throwDart(x, y) {
      const d = darts;
      x += Math.random() * 14 - 7; y += Math.random() * 14 - 7;
      const shot = hit(x, y);
      d.shots.push({ x, y, ...shot }); d.total += shot.points;
      const line = d.shots.map(s => s.label + ' (' + s.points + ' p)').join(' · ') + '<br>Totalt ' + d.total + ' p';
      if (d.shots.length < 3) {
        panel.querySelector('strong').innerHTML = line;
        drawDarts();
        return;
      }
      const prize = Math.floor(d.amount * (d.total >= 120 ? 4 : d.total >= 90 ? 2.5 : d.total >= 60 ? 1.5 : 0));
      if (prize >= 4 * d.amount) onWin?.();
      treebux += prize;
      dartRoom(line + (prize ? ' – du får ' + prize + ' TB!' : ' – ingen vinst.'));
    }

    function cards(list, visible) {
      return list.map((c, i) => {
        if (i >= visible) return '<span class="playing-card hidden"></span>';
        const suit = HOLDEM.suit(c), rank = HOLDEM.rank(c);
        return '<span class="playing-card' + (suit === 1 || suit === 2 ? ' red' : '') + '">' +
          (rank < 11 ? rank : ['Kn','D','K','E'][rank - 11]) + '♣♦♥♠'[suit] + '</span>';
      }).join('');
    }
    function poker() {
      tab = 'poker';
      show('Texas hold’em', '<p>Bonde-Berra och Kort-Kerstin gör plats för hornen.</p><p>Alla lägger 10 TB var i potten och börjar med lika mycket som du.</p><nav></nav>');
      pokerButtons();
    }
    function pokerButtons() {
      button(hand ? 'Spela igen' : 'Ge kort', () => {
        hand = HOLDEM.deal(treebux);
        treebux += hand.prize - hand.seats[0].paid;
        table();
      }, '', !treebux);
      choices();
    }
    function act(action) {
      const before = hand.seats[0].paid;
      hand.act(action);
      treebux += hand.prize - (hand.seats[0].paid - before);
      table();
    }
    function table() {
      const street = { 0: 'Före floppen', 3: 'Floppen', 4: 'Turn', 5: 'River' }[hand.count];
      const seat = s => '<div>' + s.name + '<br>' + cards(s.cards, s.hand || s === hand.seats[0] ? 2 : 0) +
        '<br>' + (s.folded ? 'Har lagt sig' : s.hand ? s.hand.name : s.paid + ' TB') + '</div>';
      show(hand.result ? 'Givens slut' : street, '<div style="display:flex;justify-content:space-evenly">' +
        hand.seats.slice(1).map(seat).join('') + '</div><p>' + cards(hand.board, hand.count) +
        '</p>' + seat(hand.seats[0]) + '<p><strong>' + (hand.result || 'Pott: ' + hand.pot() + ' TB') + '</strong></p><nav></nav>');
      if (hand.result) {
        // Three-player pot tops out at 3x your own stake; require a full contested pot (60+ TB) to announce.
        if (hand.seats[0].paid > 0 && hand.prize >= 3 * hand.seats[0].paid && hand.prize >= 60) onWin?.();
        pokerButtons(); return;
      }
      button(hand.call ? 'Syna ' + hand.call + ' TB' : 'Passa', () => act('call'));
      button('Höj med 20 TB', () => act('raise'), '', treebux < hand.call + 20);
      button('All-in · ' + treebux + ' TB', () => act('all'));
      button('Lägg dig', () => act('fold'));
      choices(false, false);
    }

    function heist(step) {
      tab = 'heist';
      raid = { step, t: 0, position: 0 };
      show('Råna casinot!', '<p>Steg ' + (step + 1) + ' av 3 · Tryck när strecket är i det gröna fältet.</p>' +
        '<div class="track"><i></i></div><p>Larmet går även om du missar!</p><nav></nav>');
      button(['Stånga kassaskåpet', 'Vråla och rafsa åt dig pengarna', 'Sparka upp dörren och stick!'][step], () => {
        if (raid.position < 0.35 || raid.position > 0.65) { alarm(false); return; }
        if (step === 1) AUDIO.bellow(); else AUDIO.smash(step ? 'wood' : 'metal');
        if (step === 2) alarm(true); else heist(step + 1);
      });
      if (!step) button('Ångra dig', lobby, 'back');
      CHOICES.mark(panel);
      meter(0);
    }
    function meter(dt) {
      raid.t += dt * (1 + raid.step * 0.25);
      raid.position = 1 - Math.abs(1 - raid.t % 2);
      panel.querySelector('.track i').style.left = raid.position * 100 + '%';
    }
    function alarm(success) {
      const haul = success ? 600 + Math.floor(Math.random() * 301) : 0;
      treebux += haul; cooldown = 45;
      if (success) robbed++;
      AUDIO.carAlarm();
      POLICE.addHeat(success ? 75 : 45, success ? 'Rånade ladcasinot i Hjärtstorp!' : 'Försökte råna ladcasinot i Hjärtstorp!',
        door.x, door.z, success ? 600 : 250);
      exit(success ? 'Du fick med dig ' + haul + ' Treebux! Polisen är på väg!' : 'Larmet går! Du flyr tomhänt.');
    }
    function leave() {
      if (raid && raid.step) alarm(false); else exit();
    }
    function key(e) {
      if (e.code === 'Escape') {
        e.preventDefault();
        leave();
      } else if (e.code === 'Space' && darts && darts.shots.length < 3) {
        e.preventDefault();
        if (!e.repeat) throwDart(darts.x, darts.y);
      }
    }
    function frame(dt) {
      if (spin) roll(dt);
      if (raid) meter(dt);
      if (darts && darts.shots.length < 3) { darts.t += dt; drawDarts(); }
    }
    function state() {
      return { tab, treebux, robbed, cooldown, last, spinning: !!spin,
        darts: darts && { count: darts.shots.length, total: darts.total, hits: darts.shots.map(s => s.points) },
        poker: hand && { count: hand.count, pot: hand.pot(), result: hand.result, prize: hand.prize, paid: hand.seats[0].paid },
        heist: raid && { ...raid } };
    }
    return { get active() { return !!tab; }, reset, approach, frame, key, state };
  }
  return { create, payout, hit };
})();

{
function fmt(t) {
  const tenths = Math.round(t * 10);
  const seconds = Math.floor(tenths / 10) % 60;
  return Math.floor(tenths / 600) + ':' + String(seconds).padStart(2, '0') + ',' + tenths % 10;
}
// The difference between two times as they are shown, rounded to tenths
function fmtDiff(a, b) {
  const tenths = Math.round(a * 10) - Math.round(b * 10), d = Math.abs(tenths);
  return (tenths < 0 ? '−' : '+') + Math.floor(d / 10) + ',' + d % 10 + ' s';
}
// Shared high scores in Supabase. Empty URL = scores stay on this device.
const TESTMODE = /[?&]test(=|&|$)/.test(location.search);
const SB_URL='https://dbakfblsqnhuffpcrgpo.supabase.co',SB_KEY='sb_publishable_vjinkX8sbCxNylaPov28OA_aWorLdI5';
const SBH={apikey:SB_KEY,'Content-Type':'application/json'};if(SB_KEY.startsWith('eyJ'))SBH.Authorization='Bearer '+SB_KEY;
const scoresUrl = SB_URL && SB_URL + '/rest/v1/scores';
const rank = (a,b) => (b.a-a.a) || (a.t-b.t);
const dstr = d => d.getDate()+'/'+(d.getMonth()+1)+' '+d.getFullYear();
function loadLocal() {
  try { return JSON.parse(localStorage.getItem('elkHS') || '[]').map(r => ({...r, a:r.a || 25})).sort(rank); }
  catch (e) { return []; }
}
function saveLocal(rec) {
  const list = [...loadLocal(), rec].sort(rank).slice(0, 10);
  if (!list.includes(rec)) return 'outside';
  try { localStorage.setItem('elkHS', JSON.stringify(list)); }
  catch (e) { return 'failed'; }
  return 'saved';
}
async function getScores() {
  if (TESTMODE || !scoresUrl) return null;
  try {
    const r = await fetch(scoresUrl + '?select=name,apples,time_s,created_at&order=apples.desc,time_s.asc&limit=10', {headers:SBH});
    if (r.ok) return (await r.json()).map(x => ({n:x.name, a:x.apples, t:x.time_s, d:dstr(new Date(x.created_at))}));
  } catch (e) {}
  return null;
}
async function renderHS(el, me, localOnly = false) {
  el.textContent = '';
  const loading = document.createElement('li');
  loading.className = 'empty';
  loading.textContent = 'Laddar topplistan…';
  el.append(loading);
  const shared = localOnly ? null : await getScores();
  if (el.firstChild !== loading) return; // A submission already refreshed this list.
  const list = shared || (TESTMODE ? [] : loadLocal());
  el.textContent = '';
  el.parentElement.querySelector('.where').textContent = (shared ? 'Gemensam topplista för alla.' : 'Lokal topplista.') +
    ' Flest äpplen vinner, sedan snabbast tid.';
  if (!list.length) {
    const li = document.createElement('li');
    li.className = 'empty';
    li.textContent = 'Inga rundor än. Ät några äpplen och bli först på listan.';
    el.append(li);
    return;
  }
  let marked = false;
  list.slice(0,10).forEach((r,i) => {
    const li = document.createElement('li');
    if (me && !marked && r.n === me.n && r.a === me.a && Math.abs(r.t-me.t) < .05) {
      li.className = 'me';
      marked = true;
    }
    for (const [c,v] of [['r',i+1],['n',r.n],['a',r.a],['t',fmt(r.t)],['d',r.d]]) {
      const sp = document.createElement('span');
      sp.className = c;
      sp.textContent = v;
      li.append(sp);
    }
    el.append(li);
  });
}
renderHS(document.getElementById('hs'));
const saveBox = document.getElementById('saveBox');
const feedback = document.createElement('p');
feedback.setAttribute('role', 'status');
saveBox.append(feedback);
function showWin(t, a, all) {
  document.getElementById('wh').textContent = all ? '25 äpplen uppätna!' : 'Rundan är slut';
  document.getElementById('wa').textContent = a;
  document.getElementById('wt').textContent = fmt(t);
  const nm = document.getElementById('nm'), button = document.getElementById('save');
  const board = document.getElementById('hs2');
  saveBox.style.display = TESTMODE ? 'none' : '';
  feedback.textContent = '';
  button.textContent = 'Spara';
  nm.disabled = button.disabled = false;
  if (!TESTMODE) try { nm.value = localStorage.getItem('elkScoreName') || localStorage.getItem('elkName') || ''; } catch (e) {}
  renderHS(board);
  document.getElementById('win').classList.add('on');
  let rec, localResult, busy = false;
  const save = async () => {
    if (TESTMODE || busy) return;
    busy = true;
    nm.disabled = button.disabled = true;
    button.textContent = 'Sparar…';
    feedback.textContent = '';
    if (!rec) {
      const n = (nm.value.trim() || 'Anonym älg').slice(0,16);
      rec = {n, a, t:Math.round(t*10)/10, d:dstr(new Date())};
      // Not elkName: the game saves the run under that one, and the start screen looks for the saved run there.
      try { localStorage.setItem('elkScoreName', n); } catch (e) {}
    }
    if (!localResult || localResult === 'failed') localResult = saveLocal(rec);
    let submitted = false;
    if (scoresUrl) {
      try {
        const response = await fetch(scoresUrl, {
          method:'POST', headers:{...SBH, Prefer:'return=minimal'},
          body:JSON.stringify({name:rec.n, apples:a, time_s:rec.t}),
        });
        submitted = response.ok;
      } catch (e) {}
    }
    if (button.onclick !== save) return; // A different round is now on screen.
    if (submitted || (!scoresUrl && localResult === 'saved')) {
      saveBox.style.display = 'none';
    } else {
      const messages = {
        saved: 'Sparad lokalt.',
        outside: 'Poängen nådde inte den lokala topp 10-listan och sparades inte på enheten.',
        failed: 'Kunde inte spara poängen på enheten.',
      };
      feedback.textContent = messages[localResult] + (scoresUrl ? ' Den gemensamma topplistan bekräftade inte resultatet.' : '');
      if (scoresUrl || localResult === 'failed') {
        button.textContent = 'Försök igen';
        button.disabled = busy = false;
      } else {
        button.textContent = 'Utanför topp 10';
      }
    }
    await renderHS(board, submitted || localResult === 'saved' ? rec : null, !submitted);
  };
  button.onclick = save;
  nm.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') save(); };
  nm.onkeyup = e => e.stopPropagation();
}
window.showWin = showWin;
window.fmt = fmt;
window.fmtDiff = fmtDiff;
}

// Keyboard shortcuts for the choice screens of the minigames (Skip-Bo, the Coronet race, the bird room and the
// bird contest, the chanterelle contest). On a computer the mouse is pointer-locked while you play, so the buttons on
// these screens can't be clicked. A minigame marks a box of buttons with CHOICES.mark(box): each button gets a small
// number badge, the number keys 1-9 press that button, and Enter presses the first one (the main choice). Boxes marked
// with { esc: true } also take Esc for their last button. The badges are hidden on touch devices, where you just tap.
// CHOICES.ask() shows the start card that every minigame opens with.
const CHOICES = (() => {
  const css = document.createElement('style');
  css.textContent = '.ck-n{display:inline-block;min-width:1.25em;padding:0 .3em;margin-right:.45em;border-radius:.35em;' +
    'background:rgba(0,0,0,.32);color:inherit;font:700 .8em/1.45 system-ui,sans-serif;text-align:center;vertical-align:.08em;box-sizing:border-box}' +
    'body:is(.touch,.pad) .ck-n{display:none}';
  document.head.appendChild(css);

  const boxes = new Set();
  const shown = el => el.isConnected && (el.checkVisibility ? el.checkVisibility() : el.getClientRects().length > 0);
  const ready = b => !b.disabled && shown(b);

  // number the buttons in a box. Call it again whenever the box's buttons are rebuilt or their text is replaced.
  // opt.enter: false when Enter must not pick anything (a quiz, where the first button is just a guess)
  function mark(box, opt = {}) {
    if (!box) return;
    boxes.add(box);
    box.dataset.ckEnter = opt.enter === false ? '0' : '1';
    box.dataset.ckEsc = opt.esc ? '1' : '0';
    let n = 0;
    for (const b of box.querySelectorAll('button')) {
      const old = b.querySelector(':scope > .ck-n');
      if (old) old.remove();
      if (++n > 9) { delete b.dataset.ck; continue; }
      b.dataset.ck = n;
      const s = document.createElement('span');
      s.className = 'ck-n'; s.textContent = n; s.setAttribute('aria-hidden', 'true');
      b.prepend(s);
    }
  }
  // the choice screen in front: the last one on the page that is showing
  function current() {
    let top = null;
    for (const box of boxes) {
      if (!box.isConnected) { boxes.delete(box); continue; }
      if (!shown(box)) continue;
      if (!top || (top.compareDocumentPosition(box) & Node.DOCUMENT_POSITION_FOLLOWING)) top = box;
    }
    return top;
  }

  // The start card every minigame opens with: a question with "1 / Enter = yes" and "2 / Esc = not now".
  // opt: { title, text (HTML), yes, no, onYes, onNo }. The game releases the mouse before asking. A choice made
  // with the mouse or the keyboard calls onPick afterwards, so the game can lock the mouse again.
  const card = document.createElement('div');
  card.id = 'ck-ask';
  card.style.cssText = 'position:fixed;inset:0;z-index:62;display:none;align-items:center;justify-content:center;background:rgba(8,10,6,.45)';
  card.innerHTML = '<div style="background:#fbf5e6;color:#2b2112;border-radius:18px;padding:20px 22px;max-width:360px;width:86%;text-align:center;' +
    'font:15px system-ui,sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.4)"><h2 id="ck-ask-t" style="margin:0 0 8px;font-size:21px"></h2>' +
    '<p id="ck-ask-p" style="margin:0 0 14px;line-height:1.45"></p><div id="ck-ask-b">' +
    '<button id="ck-ask-y" style="font:700 15px system-ui;padding:10px 16px;border-radius:12px;border:0;background:#3f7a4a;color:#fff;margin:4px;cursor:pointer"></button>' +
    '<button id="ck-ask-n" style="font:700 15px system-ui;padding:10px 16px;border-radius:12px;border:0;background:#5a5a50;color:#fff;margin:4px;cursor:pointer"></button></div></div>';
  for (const ev of ['pointerdown', 'mousedown', 'touchstart', 'click']) card.addEventListener(ev, e => e.stopPropagation());
  let askOpt = null;
  function answer(yes) {
    const o = askOpt; if (!o) return;
    cancel();
    const fn = yes ? o.onYes : o.onNo;
    if (fn) fn();
    if (api.onPick) api.onPick();
  }
  // Session teardown is not a player choice: don't run callbacks or relock the mouse.
  function cancel() {
    askOpt = null; card.style.display = 'none';
  }
  function ask(o) {
    if (!card.isConnected) document.body.appendChild(card);
    askOpt = o;
    card.querySelector('#ck-ask-t').textContent = o.title || '';
    card.querySelector('#ck-ask-p').innerHTML = o.text || '';
    card.querySelector('#ck-ask-y').textContent = o.yes || 'Ja';
    card.querySelector('#ck-ask-n').textContent = o.no || 'Inte nu';
    card.style.display = 'flex';
    mark(card.querySelector('#ck-ask-b'), { esc: true });
  }
  card.querySelector('#ck-ask-y').addEventListener('click', () => answer(true));
  card.querySelector('#ck-ask-n').addEventListener('click', () => answer(false));

  const api = { mark, current, ask, cancel, open: () => !!current(), get asking() { return !!askOpt; }, blocked: null, onPick: null };
  // capture phase, so the game's own key handling (Enter opens the chat, number keys in minigames) never sees the key
  addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
    if (api.blocked && api.blocked()) return;
    const m = /^(?:Digit|Numpad)([1-9])$/.exec(e.code);
    const enter = e.code === 'Enter' || e.code === 'NumpadEnter';
    const esc = e.code === 'Escape';
    if (!m && !enter && !esc) return;
    const box = current();
    if (!box) return;
    if (enter && t?.tagName === 'BUTTON' && ready(t) &&
        (box.closest('[data-ck-scope]') || box).contains(t)) return;
    if (esc && box.dataset.ckEsc !== '1') return;   // the minigame handles Esc itself
    let b = null;
    if (m) b = box.querySelector(`button[data-ck="${m[1]}"]`);
    else if (esc) b = [...box.querySelectorAll('button[data-ck]')].filter(ready).pop();   // Esc: the last button, "not now" / back
    else if (box.dataset.ckEnter !== '0') b = [...box.querySelectorAll('button[data-ck]')].find(ready);
    if (!b || !ready(b)) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (e.repeat) return;
    b.click();
    // still inside the key event, so the browser lets it lock the mouse again (the start card calls it itself)
    if (api.onPick && !card.contains(b)) api.onPick();
  }, true);
  return api;
})();

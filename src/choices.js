// Keyboard shortcuts for the choice screens of the minigames (Skip-Bo, the Coronet race, the bird room and the
// bird contest, the chanterelle contest). On a computer the mouse is pointer-locked while you play, so the buttons on
// these screens can't be clicked. A minigame marks a box of buttons with CHOICES.mark(box): each button gets a small
// number badge, the number keys 1-9 press that button, and Enter presses the first one (the main choice). The badges
// are hidden on touch devices, where you just tap the buttons.
const CHOICES = (() => {
  const css = document.createElement('style');
  css.textContent = '.ck-n{display:inline-block;min-width:1.25em;padding:0 .3em;margin-right:.45em;border-radius:.35em;' +
    'background:rgba(0,0,0,.32);color:inherit;font:700 .8em/1.45 system-ui,sans-serif;text-align:center;vertical-align:.08em;box-sizing:border-box}' +
    'body.touch .ck-n{display:none}';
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

  const api = { mark, current, open: () => !!current(), blocked: null, onPick: null };
  // capture phase, so the game's own key handling (Enter opens the chat, number keys in minigames) never sees the key
  addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
    if (api.blocked && api.blocked()) return;
    const m = /^(?:Digit|Numpad)([1-9])$/.exec(e.code);
    const enter = e.code === 'Enter' || e.code === 'NumpadEnter';
    if (!m && !enter) return;
    const box = current();
    if (!box) return;
    let b = null;
    if (m) b = box.querySelector(`button[data-ck="${m[1]}"]`);
    else if (box.dataset.ckEnter !== '0') b = [...box.querySelectorAll('button[data-ck]')].find(ready);
    if (!b || !ready(b)) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (e.repeat) return;
    b.click();
    if (api.onPick) api.onPick();   // still inside the key event, so the browser lets it lock the mouse again
  }, true);
  return api;
})();

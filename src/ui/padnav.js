// Menus from a gamepad: the cross or the left stick walks the buttons, A presses, B goes back.
const FOCUS = 'button:not([disabled]),select,input,[data-action]:not([disabled])';

/** The control that lies in that direction, nearest first and straight ahead before aside. */
export function nextTo(from, list, dir) {
  const c = (r) => [r.left + r.width / 2, r.top + r.height / 2], [x, y] = c(from); let best = null, score = Infinity;
  for (const o of list) {
    const [u, v] = c(o.rect), dx = u - x, dy = v - y, along = { up: -dy, down: dy, left: -dx, right: dx }[dir], aside = Math.abs(dir === 'up' || dir === 'down' ? dx : dy);
    if (along < 4) continue; const s = along + aside * 2.2; if (s < score) { score = s; best = o; }
  }
  return best;
}

export class PadNav {
  constructor(ui) { this.ui = ui; this.was = new Set(); this.at = null; this.wait = 0; }
  root() { const { dialogueEl: d, overlay: o } = this.ui; return d && !d.classList.contains('hidden') ? d : o.classList.contains('hidden') ? null : o; }
  put(el) { this.at?.classList.remove('padfocus'); this.at = el; if (!el) return; el.classList.add('padfocus'); el.focus({ preventScroll: true }); el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
  update(dt, now = [...(navigator.getGamepads?.() || [])].find((p) => p?.connected)) {
    const root = this.root(); if (!now) return;
    const held = new Set(now.buttons.map((b, i) => (b.pressed || b.value > 0.5 ? i : -1)).filter((i) => i >= 0)), [ax = 0, ay = 0] = now.axes;
    if (ay < -0.55) held.add(12); if (ay > 0.55) held.add(13); if (ax < -0.55) held.add(14); if (ax > 0.55) held.add(15);
    const hit = (i) => held.has(i) && !this.was.has(i), dir = { 12: 'up', 13: 'down', 14: 'left', 15: 'right' }, turn = [12, 13, 14, 15].find((i) => held.has(i)); let go = null;
    if (turn == null) this.wait = 0; else if (hit(turn)) { go = turn; this.wait = 0.38; } else if ((this.wait -= dt) <= 0) { go = turn; this.wait = 0.11; }
    // The button that opened a book shuts it.
    const a = hit(0), book = root && ['map', 'log'].includes(this.ui.currentPanel) && this.ui.game.input.pad.some((k, i) => k === this.ui.currentPanel && hit(i)), b = hit(1) || hit(9) || book; this.was = held; if (!root) { if (this.at) { this.at.classList.remove('padfocus'); this.at = null; } return; }
    if (b) { if (root === this.ui.overlay && this.ui._escapeAction && this.ui.game.allowEscapeClose !== false) this.ui.game.onUIAction(this.ui._escapeAction); return; } // back works before anything has been chosen
    const list = [...root.querySelectorAll(FOCUS)].map((el) => ({ el, rect: el.getBoundingClientRect() })).filter((o) => o.rect.width > 1 && o.rect.height > 1); if (!list.length) return;
    if (!this.at?.isConnected || !root.contains(this.at)) { this.at = null; if (go == null && !a) return; this.put((list.find((o) => o.el.classList.contains('primary')) || list.find((o) => !o.el.classList.contains('close-x')) || list[0]).el); if (!a) return; }
    const at = this.at;
    if (go != null) {
      if (dir[go] === 'left' || dir[go] === 'right') { // sliders and lists are worked sideways
        const s = dir[go] === 'left' ? -1 : 1, tell = () => at.dispatchEvent(new Event('input', { bubbles: true }));
        if (at.tagName === 'SELECT') { at.selectedIndex = Math.max(0, Math.min(at.options.length - 1, at.selectedIndex + s)); tell(); return; }
        if (at.type === 'range') { at.value = Number(at.value) + s * Number(at.step || 1); tell(); return; }
      }
      const to = nextTo(at.getBoundingClientRect(), list.filter((o) => o.el !== at), dir[go]); if (to) this.put(to.el);
    }
    if (a && at.tagName !== 'SELECT' && at.type !== 'range') at.click();
  }
}

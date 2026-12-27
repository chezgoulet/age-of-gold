// Menus from a gamepad: the cross or the left stick walks the buttons, A presses, B goes back,
// the bumpers turn the leaves of a book and the right stick scrolls what is too long for the screen.
import { livePad } from '../core/input.js';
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

/** What the right stick moves: the page round the chosen button if it is longer than its frame, or else the longest one there is. */
export function scroller(root, at) {
  const long = (n) => n.scrollHeight > n.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(n).overflowY);
  for (let n = at; n && n !== root.parentElement; n = n.parentElement) if (long(n)) return n;
  return [root, ...root.querySelectorAll('*')].filter(long).sort((a, b) => b.scrollHeight - b.clientHeight - (a.scrollHeight - a.clientHeight))[0] || null;
}
const nameOf = (el) => (el ? `${el.tagName}|${el.dataset.action || ''}|${el.dataset.value || ''}|${el.dataset.input || ''}` : null);

export class PadNav {
  constructor(ui) { this.ui = ui; this.was = new Set(); this.at = null; this.wait = 0; }
  root() { const { dialogueEl: d, overlay: o } = this.ui; return d && !d.classList.contains('hidden') ? d : o.classList.contains('hidden') ? null : o; }
  put(el) { this.at?.classList.remove('padfocus'); this.at = el; if (!el) return; this.on = nameOf(el); this.page = this.ui.currentPanel; el.classList.add('padfocus'); el.focus({ preventScroll: true }); el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
  update(dt, now = livePad(navigator.getGamepads?.())) {
    const root = this.root(), input = this.ui.game.input; if (!now) { if (this.at) this.put(null); this.was.clear(); return; }
    const held = new Set(now.buttons.map((b, i) => (b.pressed || b.value > 0.5 ? i : -1)).filter((i) => i >= 0)), [ax = 0, ay = 0, , ry = 0] = now.axes;
    if (ay < -0.55) held.add(12); if (ay > 0.55) held.add(13); if (ax < -0.55) held.add(14); if (ax > 0.55) held.add(15);
    const hit = (i) => held.has(i) && !this.was.has(i), dir = { 12: 'up', 13: 'down', 14: 'left', 15: 'right' }, turn = [12, 13, 14, 15].find((i) => held.has(i)); let go = null;
    if (turn == null) this.wait = 0; else if (hit(turn)) { go = turn; this.wait = 0.38; } else if ((this.wait -= dt) <= 0) { go = turn; this.wait = 0.11; }
    // The button that opened a book shuts it.
    if (input.padAsk || input.padAsked) { this.was = held; input.padAsked = !!input.padAsk; return; } // the next press is an answer, not an order
    const leaf = hit(4) ? -1 : hit(5) ? 1 : 0, a = hit(0), book = root && ['map', 'log'].includes(this.ui.currentPanel) && this.ui.game.input.pad.some((k, i) => k === this.ui.currentPanel && hit(i)), b = hit(1) || hit(9) || book; this.was = held; if (!root) { this.on = null; if (this.at) { this.at.classList.remove('padfocus'); this.at = null; } return; }
    if (b) { if (root === this.ui.overlay && this.ui._escapeAction && this.ui.game.allowEscapeClose !== false) this.ui.game.onUIAction(this.ui._escapeAction); return; } // back works before anything has been chosen
    if (Math.abs(ry) > 0.2) { const s = scroller(root, this.at); if (s) s.scrollTop += ry * 900 * dt; }
    if (leaf) { const tabs = [...root.querySelectorAll('.tab:not([disabled])')], i = tabs.findIndex((t) => t.classList.contains('active')); if (tabs.length > 1) { tabs[(i + leaf + tabs.length) % tabs.length].click(); return; } }
    const list = [...root.querySelectorAll(FOCUS)].map((el) => ({ el, rect: el.getBoundingClientRect() })).filter((o) => o.rect.width > 1 && o.rect.height > 1); if (!list.length) return;
    if (!this.at?.isConnected || !root.contains(this.at)) { this.at = null; const same = root === this.ui.overlay && this.page === this.ui.currentPanel && list.find((o) => nameOf(o.el) === this.on); if (same) this.put(same.el); if (go == null && !a && !input.usingPad) return; if (!same) this.put((list.find((o) => o.el.classList.contains('teach')) || list.find((o) => o.el.classList.contains('primary')) || list.find((o) => !o.el.classList.contains('close-x')) || list[0]).el); if (!a || !same) return; }
    const at = this.at;
    if (go != null) {
      if (dir[go] === 'left' || dir[go] === 'right') { // sliders and lists are worked sideways
        const s = dir[go] === 'left' ? -1 : 1, tell = () => at.dispatchEvent(new Event('input', { bubbles: true }));
        if (at.tagName === 'SELECT') { at.selectedIndex = Math.max(0, Math.min(at.options.length - 1, at.selectedIndex + s)); tell(); return; }
        if (at.type === 'range') { at.value = Number(at.value) + s * Number(at.step || 1); tell(); return; }
      }
      const to = nextTo(at.getBoundingClientRect(), list.filter((o) => o.el !== at), dir[go]); if (to) this.put(to.el); else if (dir[go] === 'up' || dir[go] === 'down') { const s = scroller(root, at); if (s) s.scrollTop += dir[go] === 'down' ? 90 : -90; }
    }
    if (a && at.tagName === 'SELECT') { at.selectedIndex = (at.selectedIndex + 1) % at.options.length; at.dispatchEvent(new Event('input', { bubbles: true })); } else if (a && at.type !== 'range') at.click();
  }
}

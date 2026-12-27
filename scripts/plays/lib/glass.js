// Fingers for a script, each with its own number, so a stick can be held while a button is pressed.
export async function fingers(p) {
  const held = new Set(), wait = (ms) => p.waitForTimeout(ms);
  // Chrome's test protocol can put two fingers down but not lift one of them, so held fingers are pointer events sent to whatever lies under them. Pages are tapped with real touches.
  const say = (id, type, x, y) => p.evaluate(([id, type, x, y]) => { const F = (window.__fingers ||= {}), n = type === 'pointerdown' ? (F[id] = { n: document.elementFromPoint(x, y) || document.body }).n : F[id]?.n; if (!n) return; if (x != null) Object.assign(F[id], { x, y }); (n.isConnected ? n : document.body).dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, pointerId: 100 + id, pointerType: 'touch', isPrimary: id === 1, clientX: F[id].x, clientY: F[id].y })); if (type === 'pointerup') delete F[id]; }, [id, type, x, y]);
  const on = held, down = async (id, x, y) => { held.add(id); await say(id, 'pointerdown', x, y); }, move = (id, x, y) => say(id, 'pointermove', x, y), up = async (id) => { if (held.delete(id)) await say(id, 'pointerup'); };
  const box = (sel) => p.evaluate((sel) => { const n = [...document.querySelectorAll(sel)].find((e) => e.getClientRects().length); if (!n) return null; const r = n.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, sel);
  let home = null; const F = {
    want: [0, 0], down, move, up,
    /** Push the stick this far each way, or let it go. */
    async stick(x, y) {
      if (!x && !y) { home = null; await up(1); return; }
      if (!home || !on.has(1)) { const b = await box('#touch-stick .base'); if (!b) return; home = b; await down(1, b.x, b.y); } await move(1, home.x + x * 48, home.y + y * 48);
    },
    /** Drag on the open view. */
    async look(dx, dy) { const v = p.viewportSize(), x = v.width * 0.5, y = v.height * 0.42; await down(2, x, y); for (let i = 1; i <= 4; i++) { await move(2, x + dx * i / 4, y + dy * i / 4); await wait(12); } await up(2); },
    async press(action, ms = 90) { const b = await box(`#touch:not(.hidden) [data-do="${action}"]:not(.hidden)`); if (!b) return false; await down(3, b.x, b.y); await wait(ms); await up(3); return true; },
    tap: (x, y) => p.touchscreen.tap(x, y),
    async close() { const b = await box('#overlay:not(.hidden) .close-x') || await box('#overlay:not(.hidden) [data-action="close-panel"]'); if (b) await F.tap(b.x, b.y); return !!b; },
    /** Bring the first button that answers into view and tap it. */
    async tapPage(test) {
      const b = await p.evaluate((src) => { const ok = eval(src), n = [...document.querySelectorAll('#overlay button,#dialogue button')].find((e) => e.getClientRects().length && !e.disabled && ok({ t: e.innerText || '', a: e.dataset.action || '', teach: e.classList.contains('teach') })); if (!n) return null; n.scrollIntoView({ block: 'center' }); const r = n.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, `(${test})`);
      if (!b) return false; await wait(120); await F.tap(b.x, b.y); await wait(250); return true;
    },
  };
  return F;
}

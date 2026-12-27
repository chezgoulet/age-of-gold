// Runs in the page: timed key presses for the games of timing, sent through the browser's own key events, with a human's delay.
window.fingers = (() => {
  const send = (type, code) => window.dispatchEvent(new KeyboardEvent(type, { code, bubbles: true })), down = new Set();
  const hold = (code) => { if (!down.has(code)) { down.add(code); send('keydown', code); } }, lift = (code) => { if (down.delete(code)) send('keyup', code); }, tap = (code) => { send('keydown', code); setTimeout(() => send('keyup', code), 60); };
  const GUARD = { high: 'KeyW', low: 'KeyS', left: 'KeyA', right: 'KeyD' }, CUT = { high: 'KeyI', mid: 'KeyJ', low: 'KeyK', left: 'KeyU', right: 'KeyO' }, STEP = { up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD', look: 'Space' };
  let seen = null, at = 0, struck = 0, fought = false;
  /** A fair swordsman: sees a cut coming after a quarter of a second, parries or covers it, and strikes where the guard is not. */
  function fence(now) {
    const d = g.duel; if (!d?.active || g.uiPaused) { if (fought) for (const c of Object.values(GUARD)) lift(c); fought = false; return; } fought = true; const e = d.enemy, me = d.player, key = d.raider ? `r${d.raider.stance}` : e.attackQueued ? `e${e.telegraphStance}` : null;
    if (key !== seen) { seen = key; at = now; } const line = d.raider?.stance || (e.attackQueued ? e.telegraphStance : null);
    if (line) { if (now - at > 260) { for (const [k, c] of Object.entries(GUARD)) (k === line ? hold : lift)(c); if (!d.raider && e.windup < 0.24 && !me.parryTimer && !me.parryLock && me.stamina > 10) tap('KeyH'); } return; }
    for (const c of Object.values(GUARD)) lift(c); if (now - struck < 720 || me.stagger > 0 || me.recover > 0 || me.stamina < (e.stagger > 0.1 || e.guardBroken > 0 ? 14 : 60)) return; struck = now;
    if (me.pistolShots > 0 && me.pistolLoaded) { tap('KeyP'); return; } const open = Object.keys(CUT).filter((k) => k !== e.guard); tap(CUT[open[Math.floor(Math.random() * open.length)]]);
  }
  /** Feet that land within a twentieth of a second or so. */
  function step() {
    const d = g.dance; if (!d || d.phase !== 'dancing' || g.uiPaused || g.crossing) return;
    for (const n of d.notes) { n._plan ??= n.time + (Math.random() - 0.5) * 0.12; if (d.teaching ? d.lesson === n && !d.holding && d.time > n.time - 0.25 && performance.now() - (n._at || 0) > 500 : !n.judged && d.time >= n._plan && !n._did) { n._did = true; n._at = performance.now(); const c = STEP[n.dir]; if (n.hold) { hold(c); n._up = n.hold + 0.08; window._holding = { c, n }; } else tap(c); break; } }
    const h = window._holding; if (h && d.time >= h.n.time + h.n._up) { lift(h.c); window._holding = null; }
  }
  /** Strike as the spade comes over the hole, going by the mark on the screen. */
  let dug = 0; function spade(now) { const m = document.getElementById('dig-swing'); if (g.mode !== 'treasure' || !m || g.uiPaused || g.dig?.status !== 'digging' || now - dug < 350) return; if (Math.abs(parseFloat(m.style.left) - 50) < 9) { dug = now; tap('Space'); } }
  const on = { fence: true, step: true, spade: true }; (function loop() { const now = performance.now(); try { if (on.fence) fence(now); if (on.step) step(); if (on.spade) spade(now); } catch (e) { console.error('fingers', e.message); } requestAnimationFrame(loop); })();
  return { tap, hold, lift, on };
})();

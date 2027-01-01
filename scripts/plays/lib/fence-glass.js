// Runs in the page: a fair swordsman with two thumbs. The left one sets the guard on the stick, the right one presses.
window.thumbs = (() => {
  const g = window.__GAME__.game, send = (n, type, id, x, y) => n.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: id, pointerType: 'touch', clientX: x, clientY: y })), mid = (n) => { const r = n.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
  const WAY = { high: [0, -1], low: [0, 1], left: [-1, 0], right: [1, 0] }; let line = 'mid', home = null, seen = null, at = 0, struck = 0, fought = false, was = null;
  const lean = (to) => { if (to === line) return; const pad = document.getElementById('touch-stick'); if (to === 'mid') { if (home) send(pad, 'pointerup', 81, ...home); home = null; } else { if (!home) { home = mid(pad.querySelector('.base')); send(pad, 'pointerdown', 81, ...home); } send(pad, 'pointermove', 81, home[0] + WAY[to][0] * 46, home[1] + WAY[to][1] * 46); } line = to; };
  const press = (a) => { const n = document.querySelector(`#touch [data-do="${a}"]:not(.hidden)`); if (!n) return; send(n, 'pointerdown', 82, ...mid(n)); setTimeout(() => send(n, 'pointerup', 82, ...mid(n)), 60); };
  function fence(now) {
    const d = g.duel; if (!d?.active || g.uiPaused) { if (fought) { fought = false; line = 'mid'; home = null; } return; } fought = true; const e = d.enemy, me = d.player, step = d.coach?.step.id; if (step !== was) { was = step; struck = now + 700; }
    const key = d.raider ? `r${d.raider.stance}` : e.attackQueued ? `e${e.telegraphStance}` : null; if (key !== seen) { seen = key; at = now; }
    const blow = d.raider?.stance || (e.attackQueued ? e.telegraphStance : null);
    if (blow) { if (now - at > 260) { lean(blow); if (step !== 'cover' && !d.raider && e.windup < 0.24 && !me.parryTimer && !me.parryLock && me.stamina > 10) press(step === 'away' ? 'dodge' : 'parry'); } return; }
    if (now - struck < 720 || me.stagger > 0 || me.recover > 0 || me.stamina < (e.stagger > 0.1 || e.guardBroken > 0 ? 14 : 50)) { lean('mid'); return; }
    const open = ['high', 'mid', 'low', 'left', 'right'].filter((k) => k !== e.guard), to = open[Math.floor(Math.random() * open.length)]; struck = now; if (step === 'feint' && !(e.guardBroken > 0)) { press('feint'); return; } if (step === 'kick') { press('kick'); return; }
    lean(to); setTimeout(() => press('fire'), 90);
  }
  (function loop() { try { fence(performance.now()); } catch (e) { console.error('thumbs', e.message); } requestAnimationFrame(loop); })(); return { press, lean };
})();

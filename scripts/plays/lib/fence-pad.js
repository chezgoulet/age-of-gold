// Runs in the page: a fair swordsman with a gamepad (window.__pad). The left stick sets the guard, the buttons are the ones a player would press.
window.padHand = (() => {
  const g = window.__GAME__.game, WAY = { high: [0, -1], low: [0, 1], left: [-1, 0], right: [1, 0], mid: [0, 0] }; let line = 'mid', seen = null, at = 0, struck = 0, fought = false, was = null;
  const lean = (to) => { [window.__pad.axes[0], window.__pad.axes[1]] = WAY[to]; line = to; };
  const press = (a) => { const i = g.input.pads.duel.indexOf(a); if (i < 0) return; window.__pad.buttons[i] = { pressed: true, value: 1 }; setTimeout(() => { window.__pad.buttons[i] = { pressed: false, value: 0 }; }, 60); };
  function fence(now) {
    const d = g.duel; if (!d?.active || g.uiPaused) { if (fought) { fought = false; lean('mid'); } return; } fought = true; const e = d.enemy, me = d.player, step = d.coach?.step.id; if (step !== was) { was = step; struck = now + 700; }
    const key = d.raider ? `r${d.raider.stance}` : e.attackQueued ? `e${e.telegraphStance}` : null; if (key !== seen) { seen = key; at = now; }
    const blow = d.raider?.stance || (e.attackQueued ? e.telegraphStance : null);
    if (blow) { if (now - at > 260) { lean(blow); if (step !== 'cover' && !d.raider && e.windup < 0.24 && !me.parryTimer && !me.parryLock && me.stamina > 10) press(step === 'away' ? 'dodge' : 'parry'); } return; }
    if (now - struck < 720 || me.stagger > 0 || me.recover > 0 || me.stamina < (e.stagger > 0.1 || e.guardBroken > 0 ? 14 : 50)) { lean('mid'); return; }
    const open = ['high', 'mid', 'low', 'left', 'right'].filter((k) => k !== e.guard), to = open[Math.floor(Math.random() * open.length)]; struck = now; if (step === 'feint' && !(e.guardBroken > 0)) { press('feint'); return; } if (step === 'kick') { press('kick'); return; }
    lean(to); setTimeout(() => press('fire'), 90);
  }
  (function loop() { try { fence(performance.now()); } catch (e) { console.error('padHand', e.message); } requestAnimationFrame(loop); })(); return { press, lean };
})();

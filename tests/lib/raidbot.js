// A careful intruder: plans over the street grid, dear where eyes are now or soon will be.
export function plan(nav, st, from, to, hot) {
  const s = nav.nearest(from.x, from.z), g = nav.nearest(to.x, to.z); if (s < 0 || g < 0) return null;
  const D = new Map([[s, 0]]), P = new Map(), heap = [[0, s]], G = nav.pos(g), seenAt = new Map();
  const cost = (c) => { if (seenAt.has(c)) return seenAt.get(c); const p = nav.pos(c); let v = 0; for (const k of st.guards) { if (k.knockedOut) continue; const d = Math.hypot(k.x - p.x, k.z - p.z); if (d < 5) v += 6; const e = st.perceive(k, { ...p, crouch: true, moving: 1 }); if (e > 0) v += 4 + e * 60; } seenAt.set(c, v); return v; };
  while (heap.length) {
    let bi = 0; for (let i = 1; i < heap.length; i++) if (heap[i][0] < heap[bi][0]) bi = i; const [f, c] = heap.splice(bi, 1)[0]; if (c === g) break;
    if (P.has('x' + c)) continue; P.set('x' + c, 1); const p = nav.pos(c);
    for (const n of around(nav, c)) { const q = nav.pos(n), st2 = Math.hypot(q.x - p.x, q.z - p.z), nd = D.get(c) + st2 * (1 + cost(n)); if (nd < (D.get(n) ?? 1e9)) { D.set(n, nd); P.set(n, c); heap.push([nd + Math.hypot(q.x - G.x, q.z - G.z), n]); } }
  }
  if (!D.has(g)) return null; const out = []; let c = g; while (c !== s) { out.push(nav.pos(c)); c = P.get(c); } return out.reverse();
}
function around(nav, c) { const w = nav.w, o = []; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { if (!i && !j) continue; const n = c + j * w + i; if (n >= 0 && n < nav.open.length && Math.abs(n % w - c % w) <= 1 && nav.open[n] && (!i || !j || (nav.open[c + i] && nav.open[c + j * w]))) o.push(n); } return o; }
export function raid({ nav, st, dock, style = 'careful', limit = 420, desk = false }) {
  const p = { x: dock.x, z: dock.z - 10, crouch: false, moving: 0, sprint: false }; let path = [], think = 0, wait = 0, stage = 'turnkey', dt = 0.05; const ev = {};
  if (style !== 'careful') stage = 'prison';
  while (st.time < limit) {
    const tk = st.guards.find((g) => g.turnkey), careful = style === 'careful' && !st.alarm;
    if (stage === 'turnkey' && (st.keys || !tk)) stage = 'prison'; if (stage === 'prison' && st.prisonerFreed) stage = desk ? 'desk' : 'exit'; if (stage === 'desk' && st.papers) stage = 'exit';
    let to = st.alarm && !st.prisonerFreed ? st.exit : stage === 'turnkey' ? { x: tk.x - Math.sin(tk.heading) * 1.3, z: tk.z - Math.cos(tk.heading) * 1.3 } : st[stage];
    if ((think -= dt) <= 0) { think = 0.35; path = (careful ? plan(nav, st, p, to) : nav.path(p, to)) || [to]; }
    while (path.length > 1 && Math.hypot(path[0].x - p.x, path[0].z - p.z) < 0.7) path.shift();
    const n = path[0] || to, L = Math.hypot(n.x - p.x, n.z - p.z), near = Math.min(...st.guards.filter((g) => !g.knockedOut).map((g) => Math.hypot(g.x - p.x, g.z - p.z)));
    const eyes = (x, z) => st.guards.some((g) => !g.knockedOut && st.perceive(g, { x, z, crouch: true, moving: 1 }) > 0), h = L > 0.01 ? [(n.x - p.x) / L, (n.z - p.z) / L] : [0, 0];
    p.sprint = style === 'run' || st.alarm; p.crouch = careful && near < 16; let go = L > 0.3;
    if (careful && eyes(p.x + h[0] * 1.5, p.z + h[1] * 1.5) && !eyes(p.x, p.z)) { wait += dt; if (wait < 9) go = false; else if (wait > 14) wait = 0; } else if (go) wait = Math.max(0, wait - dt * 0.3);
    const foe = st.reach(p); if (foe && st.isBehind(foe, p) && style === 'careful') st.takedown(p, foe.id);
    if (st.task(p) && (stage === 'prison' || stage === 'desk')) { go = false; st.work(dt, p); } else st.job = null;
    if (go) { const v = p.crouch ? 1.7 : p.sprint ? 7.1 : 4.3, s = Math.min(L, v * dt), x = p.x + h[0] * s, z = p.z + h[1] * s; p.x = x; p.z = z; } p.moving = go ? 1 : 0;
    for (const e of st.update(dt, p)) if (e.type !== 'update') ev[e.type] = (ev[e.type] || 0) + 1;
    if (st.status === 'caught') return { end: 'caught', t: st.time, ev, freed: st.prisonerFreed, at: [p.x | 0, p.z | 0] };
    if ((stage === 'exit' || (st.alarm)) && Math.hypot(p.x - st.exit.x, p.z - st.exit.z) < 8.5) return { end: st.prisonerFreed ? 'away' : 'fled', t: st.time, ev, freed: st.prisonerFreed };
  }
  return { end: 'slow', t: st.time, ev, freed: st.prisonerFreed, at: [p.x | 0, p.z | 0], stage };
}
/** A captain with a string of hands: looks round the corner first, or does not. */
export function smuggle({ nav, st, dock, style = 'careful', limit = 700 }) {
  const p = { x: dock.x, z: dock.z - 6, crouch: false, moving: 0, sprint: false }, r = st.runners, dt = 0.05; let path = [], think = 0, wait = 0;
  while (st.time < limit) {
    const back = !r.carried || st.alarm, to = back ? st.exit : r.door, careful = style === 'careful' && !st.alarm;
    if (back && Math.hypot(p.x - st.exit.x, p.z - st.exit.z) < 7 && !st.alarm && (!r.stock || !r.out.length)) return { end: 'away', t: st.time, landed: r.landed, lost: r.lost };
    if (!r.stock && !r.carried && Math.hypot(p.x - st.exit.x, p.z - st.exit.z) < 8.5) return { end: 'fled', t: st.time, landed: r.landed, lost: r.lost };
    if ((think -= dt) <= 0) { think = 0.35; path = (careful ? plan(nav, st, p, to) : nav.path(p, to)) || [to]; }
    while (path.length > 1 && Math.hypot(path[0].x - p.x, path[0].z - p.z) < 0.7) path.shift();
    const n = path[0] || to, L = Math.hypot(n.x - p.x, n.z - p.z), h = L > 0.01 ? [(n.x - p.x) / L, (n.z - p.z) / L] : [0, 0], near = Math.min(99, ...st.guards.filter((g) => !g.knockedOut).map((g) => Math.hypot(g.x - p.x, g.z - p.z)));
    const eyes = (x, z) => st.guards.some((g) => !g.knockedOut && st.perceive(g, { x, z, crouch: true, moving: 1 }) > 0);
    p.crouch = careful && near < 18; p.sprint = st.alarm; let go = L > 0.3;
    if (careful && eyes(p.x + h[0] * 2, p.z + h[1] * 2) && !eyes(p.x, p.z)) { wait += dt; if (wait < 10) go = false; else if (wait > 15) wait = 0; } else if (go) wait = Math.max(0, wait - dt * 0.3);
    const foe = st.reach(p); if (foe && careful && st.isBehind(foe, p)) st.takedown(p, foe.id);
    if (st.alarm && Math.hypot(p.x - st.exit.x, p.z - st.exit.z) < 6) go = false;
    if (st.task(p) && r.near(r.door).length >= r.hands.filter((x) => x.load).length) { go = false; st.work(dt, p); } else { st.job = null; if (!back && Math.hypot(p.x - to.x, p.z - to.z) < 1) go = false; }
    if (!r.carried && r.stock && Math.hypot(p.x - st.exit.x, p.z - st.exit.z) < 4) go = false;
    if (go) { const v = p.crouch ? 1.7 : p.sprint ? 7.1 : 4.3, s = Math.min(L, v * dt); p.x += h[0] * s; p.z += h[1] * s; } p.moving = go ? 1 : 0;
    st.update(dt, p); if (st.status === 'caught') return { end: 'caught', t: st.time, landed: r.landed, lost: r.lost + r.left };
  }
  return { end: 'slow', t: st.time, landed: r.landed, lost: r.lost };
}

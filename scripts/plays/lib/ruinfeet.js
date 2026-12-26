// Runs in the page: walks a lost city by held keys. It looks at what a player can see (raised slabs, the swinging stone, the glowing vents) and never sets a position.
window.ruinfeet = (() => {
  const F = window.fingers, KEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft'], rest = () => KEYS.forEach(F.lift), frame = () => new Promise((r) => requestAnimationFrame(r));
  const turn = (rad) => { const c = g.input.canvas; if (!g.input.pointerLocked && !g.input.mouse.buttons.size) c.dispatchEvent(new MouseEvent('mousedown', { button: 2, bubbles: true })); c.dispatchEvent(new MouseEvent('mousemove', { movementX: rad / 0.0022, bubbles: true })); };
  const face = (to) => { const e = to - g.cameraYaw; turn(Math.atan2(Math.sin(e), Math.cos(e)) * 0.35); return Math.abs(Math.atan2(Math.sin(e), Math.cos(e))); };
  /** Straight to a place, looking where he goes. False if he got stuck or the visit ended. */
  async function to(x, z, { near = 0.35, run = false, limit = 14 } = {}) {
    const t0 = performance.now(); let at = null, stuck = 0; while (performance.now() - t0 < limit * 1000) {
      if (g.mode !== 'city' || g.crossing) { rest(); return false; } const p = g.cityCharPos, d = Math.hypot(x - p.x, z - p.z); if (d < near) { rest(); return true; }
      const cat = g.jaguar && !g.jaguar.gone && ['stalk', 'charge'].includes(g.jaguar.state) && g.jaguar.seen; if (cat && window.ruinlog.at(-1) !== 'cat') { window.ruinlog.push('cat'); }
      if (cat && Math.hypot(g.jaguar.x - p.x, g.jaguar.z - p.z) < 16) { rest(); face(Math.atan2(g.jaguar.x - p.x, g.jaguar.z - p.z)); if (Math.random() < 0.02) F.tap('KeyF'); await frame(); continue; }
      const off = face(Math.atan2(x - p.x, z - p.z)); (off < 0.3 ? F.hold : F.lift)('KeyW'); (run && off < 0.3 ? F.hold : F.lift)('ShiftLeft'); if (at && off < 0.3 && Math.hypot(p.x - at.x, p.z - at.z) < 0.004) { if (++stuck > 90) { rest(); window.ruinlog.push(`stuck ${p.x.toFixed(1)},${p.z.toFixed(1)} for ${x.toFixed(1)},${z.toFixed(1)}`); return false; } } else stuck = 0; at = { ...p }; await frame();
    } rest(); window.ruinlog.push(`slow ${x},${z}`); return false;
  }
  const wait = async (ok, ms = 12000) => { const t = performance.now(); while (performance.now() - t < ms) { if (ok()) return true; await frame(); } return false; };
  const E = async () => { F.tap('KeyE'); await new Promise((r) => setTimeout(r, 350)); };
  // The avenue, region by region from the door outward; `R` is which court he stands in.
  const region = () => { const z = g.cityCharPos.z; return z > 36.3 ? 0 : z > 26.4 ? 1 : z > 20.2 ? 2 : 3; }, INNER = [38, 28.2, 21.2, 12.6];
  async function slabs() {
    const S = g.ruinTraps.plan.slabs, ok = (r, c) => c >= 0 && c < 4 && r < 4 && !S[r * 4 + c].trapped, from = [0, 1, 2, 3].filter((c) => ok(0, c)).map((c) => [[0, c]]), seen = new Set(); let way = null; while (from.length) { const w = from.shift(), [r, c] = w.at(-1), k = `${r}${c}`; if (seen.has(k)) continue; seen.add(k); if (r === 3) { way = w; break; } for (const [a, b] of [[r + 1, c], [r, c - 1], [r, c + 1]]) if (ok(a, b)) from.push([...w, [a, b]]); }
    window.ruinlog.push(`slabs ${JSON.stringify(way)}`); const cell = ([r, c]) => S[r * 4 + c]; await to(cell(way[0]).x, 37.4); for (const s of way) if (!await to(cell(s).x, cell(s).z, { near: 0.3 })) return false; return to(cell(way.at(-1)).x, 28.6);
  }
  /** Past everything that swings between two places on the avenue, going when the last blow has just gone by. */
  async function dash(z0, z1) {
    const T = g.ruinTraps, dir = Math.sign(z1 - z0), hot = [...T.plan.stones.map((s) => ({ s, z: s.z })), ...T.plan.fires.map((f) => ({ f, z: f.z }))].filter((h) => (h.z - z0) * dir > 0 && (z1 - h.z) * dir > 0).sort((a, b) => (a.z - b.z) * dir);
    for (const h of hot) { await to(0, h.z - dir * 1.55, { near: 0.22 }); face(dir > 0 ? 0 : Math.PI); if (!T.asleep) await wait(() => { face(dir > 0 ? 0 : Math.PI); if (T.asleep) return true; const t = T.t; let clear = true; for (let k = 0; k <= 0.62; k += 0.04) { T.t = t + k; if (h.s ? Math.abs(T.swing(h.s)) < 1.45 : T.fire(h.f) === 2) clear = false; } T.t = t; return clear; }, 9000); if (!await to(0, h.z + dir * 1.35, { near: 0.35, run: true })) return false; }
    return to(0, z1, { near: 0.5 });
  }
  async function court(n) { for (let k = 0; k < 6 && region() !== n; k++) { const r = region(); if (g.mode !== 'city') return false; if (r === 0) { if (!await slabs()) return false; } else { const next = r + Math.sign(n - r); await to(0, INNER[r]); if (!await dash(g.cityCharPos.z, INNER[next])) return false; } } return region() === n; }
  async function press(glyph) { const s = g.cityScene.stelae.find((q) => q.g === glyph), n = s.z > 26 ? 1 : s.z > 20 ? 2 : 3; if (!await court(n)) return false; const lane = n === 3 ? 11 : n === 2 ? 21.3 : 28.6; await to(0, lane); await to(Math.sign(s.x) * 10.6, lane, { near: 0.5 }); await to(s.x - Math.sign(s.x) * 1.9, s.z, { near: 0.7, limit: 6 }); window.ruinlog.push(`${glyph}: ${document.querySelector('#hud-prompt.show,#prompt.show')?.innerText}`); await E(); await to(0, lane, { near: 0.6 }); return true; }
  /** Up the pyramid: a route over the ledges from where he stands to the next vine, or the top, going round anything loose. */
  async function climb() {
    const A = g.cityScene.ascent, zz = g.cityScene.summit.z, me = () => ({ x: g.cityCharPos.x, z: g.cityCharPos.z - zz }), q = 0.45;
    const route = (goal) => { const s = me(), h0 = A.h, key = (x, z) => `${Math.round(x / q)},${Math.round(z / q)}`, open = [{ ...s, h: h0, up: null }], seen = new Set([key(s.x, s.z)]); let end = null; const loose = (p) => { const f = A.plan.loose, L = Math.round(p.h / A.rise) - 1; return f.length && A.looseAt(p.x, p.z, L) >= 0; };
      for (let i = 0; i < open.length && i < 60000; i++) { const c = open[i]; A.h = c.h; if (goal(c)) { end = c; break; } for (const [dx, dz] of [[q, 0], [-q, 0], [0, q], [0, -q]]) { A.h = c.h; const to = { x: c.x + dx, z: c.z + dz }; if (!A.holds(c, to) && c.h < 0.01) { if (Math.abs(to.x) > 14 || to.z > A.foot + 9 || to.z < A.foot - 0.1 || !g.cityScene.clearRun(c.x, c.z + zz, to.x, to.z + zz)) continue; const k = key(to.x, to.z); if (seen.has(k)) continue; seen.add(k); open.push({ ...to, h: 0, up: c }); continue; } const n = A.walk(c, to); if (Math.hypot(n.x - to.x, n.z - to.z) > 0.01) continue; const k = `${key(n.x, n.z)}`; if (seen.has(k) || loose({ ...n, h: A.h })) continue; seen.add(k); open.push({ ...n, h: A.h, up: c }); } }
      A.h = h0; if (!end) return null; const out = []; for (let c = end; c; c = c.up) out.unshift(c); return out; };
    const follow = async (way) => { for (let i = 1; i < way.length; i += i + 2 < way.length ? 2 : 1) { const p = way[Math.min(i, way.length - 1)]; if (!await to(p.x, p.z + zz, { near: 0.3, limit: 8 })) return false; } return true; };
    for (let leg = 0; leg < 12; leg++) { if (A.up) return true; const way = route((c) => c.h > A.top - 0.6 || (A.vineAt(c)?.up && c.h > h(A) - 0.1)); window.ruinlog.push(`leg ${leg} h ${A.h.toFixed(1)} ${way ? way.length : 'NO WAY'}`); if (!way || !await follow(way)) return false; if (A.vineAt(me())?.up) { window.ruinlog.push(document.querySelector('#hud-prompt.show,#prompt.show')?.innerText || 'no prompt at the vine'); await E(); await wait(() => !A.climb, 9000); } } return A.up;
  }
  const h = (A) => A.h;
  /** The four stands: tries every short order of presses in his head, as a player with a pencil would, then does the shortest. */
  async function stands() {
    const A = g.cityScene.ascent, zz = g.cityScene.summit.z, L = A.lock, at = (i) => ({ x: [-3.8, -1.7, 1.7, 3.8][i], z: 3.35 + 1.15 + zz }), copy = (l) => Object.assign(Object.create(Object.getPrototypeOf(l)), l, { state: [...l.state] }); let open = [{ l: copy(L), did: [] }], plan = L.solved ? [] : null; const seen = new Set(); while (open.length && !plan) { const n = open.shift(); for (let i = 0; i < 4 && !plan; i++) { const l = copy(n.l); l.press(i); const k = l.state.join(); if (l.solved) plan = [...n.did, i]; else if (!seen.has(k)) { seen.add(k); open.push({ l, did: [...n.did, i] }); } } } window.ruinlog.push(`${L.kind}: ${plan}`);
    for (const i of plan || []) { await to(at(i).x, at(i).z, { near: 0.35 }); await E(); } await to(0, 3.6 + zz, { near: 0.4 }); await to(0, 2.9 + zz, { near: 0.4 }); window.ruinlog.push(document.querySelector('#hud-prompt.show,#prompt.show')?.innerText || 'no prompt at the relic'); await E(); return A.taken;
  }
  window.ruinlog = []; return { to, press, climb, stands, court, rest };
})();

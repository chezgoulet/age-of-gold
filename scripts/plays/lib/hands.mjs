// A player's hands for the play scripts: real keys, real clicks, and mouse travel through the game's own listeners.
import fs from 'node:fs';
let server = null;
/** The rules of the game, read here in node: `await sim('treasure')`. */
export async function sim(name) { if (!server) { const { createServer } = await import('vite'); server = await createServer({ server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } }); } return server.ssrLoadModule(`/src/sim/${name}.js`); }
export const done = async () => { await server?.close(); server = null; };
export async function hands({ p, wait }) {
  const run = (f, a) => p.evaluate(f, a), t0 = Date.now(), held = new Set();
  const T = () => `${((Date.now() - t0) / 1000).toFixed(0)}s`, log = (...a) => console.log(T(), ...a);
  await run((src) => { window.g = window.__GAME__.game || window.__GAME_INSTANCE__; const s = document.createElement('script'); s.textContent = src; document.head.append(s);
    window.toasts = []; new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) if (n.classList?.contains('toast')) window.toasts.push(n.innerText.replace(/\s+/g, ' ')); }).observe(document.body, { childList: true, subtree: true });
  }, fs.readFileSync(new URL('../../../tests/lib/raidbot.js', import.meta.url), 'utf8').replace(/^export /gm, '') + fs.readFileSync(new URL('./fingers.js', import.meta.url), 'utf8'));
  const keys = async (want) => { for (const k of held) if (!want.includes(k)) { await p.keyboard.up(k); held.delete(k); } for (const k of want) if (!held.has(k)) { await p.keyboard.down(k); held.add(k); } };
  const press = async (k, after = 250) => { await p.keyboard.press(k, { delay: 60 }); await wait(after); };
  /** Mouse travel, as the browser reports it with the pointer locked or a button down. */
  const turn = (rad) => run((dx) => { const c = g.input.canvas; if (!g.input.pointerLocked && !g.input.mouse.buttons.size) c.dispatchEvent(new MouseEvent('mousedown', { button: 2, bubbles: true })); c.dispatchEvent(new MouseEvent('mousemove', { movementX: dx, bubbles: true })); }, rad / 0.0022);
  const news = async () => { for (const t of await run(() => window.toasts.splice(0))) log('  toast:', t); };
  const look = () => run(() => ({ mode: g.mode, panel: g.ui.currentPanel || null, dlg: !g.ui.dialogueEl.classList.contains('hidden'), crossing: !!g.crossing, prompt: document.querySelector('#hud-prompt.show,#prompt.show')?.innerText || '', card: document.querySelector('.qm-head span')?.innerText || '' }));
  const until = async (f, ms = 20000, a) => { const end = Date.now() + ms; while (Date.now() < end) { if (await run(f, a)) return true; await wait(200); } return false; };
  const settle = async () => { await wait(300); await until(() => !g.crossing, 40000); await wait(500); };
  /** Press a button as a player would: it must be on the screen and not covered. */
  const click = async (sel, after = 700) => { try { await p.locator(sel).first().click({ timeout: 5000 }); await wait(after); await news(); return true; } catch (e) { log('NO CLICK', sel, e.message.split('\n')[0].slice(0, 160)); return false; } };
  const buttons = () => run(() => [...document.querySelectorAll('button')].filter((b) => b.offsetParent).map((b) => `${b.dataset.action || ''}${b.dataset.value ? `=${b.dataset.value}` : ''}${b.disabled ? '(off)' : ''}: ${b.innerText.replace(/\s+/g, ' ').slice(0, 70)}`));
  const words = () => run(() => (g.ui.overlay?.innerText || '').replace(/\s+/g, ' ').slice(0, 1500));
  const begin = async (opts = {}, setup = null, arg) => { await run(async (o) => { await window.__GAME__.newGame({ era: '1680', nation: 'England', ...o }); g.ui.hideDialogue(); g._introChoices = false; g._choose = null; g.lessons.begin(false); }, opts); await wait(2500); if (setup) await run(setup, arg); };
  /** Walk in town to a point (town measure) by the street grid, turning with the mouse. */
  const walkTo = async (find, { stop = 2, limit = 90000, run: hurry = true, arg } = {}) => {
    const end = Date.now() + limit; let stuck = 0, last = null;
    while (Date.now() < end) {
      const s = await run(([src, a, stop]) => { if (g.mode !== 'port' || g.crossing) return { out: g.mode }; const to = (0, eval)(`(${src})`)(a), me = g.charPos; if (!to) return { none: true }; const d = Math.hypot(to.x - me.x, to.z - me.z); if (d < stop) return { d, there: true };
        const nav = g.portVisual.life?.nav, path = nav?.path(me, to) || [to]; while (path.length > 1 && Math.hypot(path[0].x - me.x, path[0].z - me.z) < 1.1) path.shift(); const n = path[0]; let e = Math.atan2(n.x - me.x, n.z - me.z) - g.cameraYaw; e = Math.atan2(Math.sin(e), Math.cos(e)); return { d, e, x: me.x, z: me.z, panel: g.ui.currentPanel, dlg: !g.ui.dialogueEl.classList.contains('hidden') }; }, [find.toString(), arg, stop]);
      if (s.there || s.none || s.out || s.panel || s.dlg) { await keys([]); return s; }
      if (last && Math.hypot(s.x - last.x, s.z - last.z) < 0.1) { if (++stuck > 25) { await keys([]); log('STUCK at', s.x.toFixed(1), s.z.toFixed(1), 'dist', s.d.toFixed(1)); return { stuck: true, ...s }; } } else stuck = 0; last = s;
      await turn(s.e * 0.8); await keys(Math.abs(s.e) > 1.2 ? [] : hurry && s.d > 6 ? ['KeyW', 'ShiftLeft'] : ['KeyW']); await wait(90);
    }
    await keys([]); return { slow: true };
  };
  /** Go through whatever is being said, one answer at a time. */
  const talk = async (pick = 0, most = 8) => { for (let i = 0; i < most; i++) { const d = await run(() => (g.ui.dialogueEl.classList.contains('hidden') ? null : g.ui.dialogueEl.innerText.replace(/\s+/g, ' ').slice(0, 600))); if (!d) break; log('  said:', d); await click(`[data-action="dialogue-choice"] >> nth=${pick}`, 600); } };
  /** Walk to a door, open it, and say what is in the room. */
  const enter = async (id, panel) => { const s = await place(id); if (!s.there) { log('did not reach', id, JSON.stringify(s)); if (s.dlg) await talk(); } await wait(300); log('prompt at', id, (await look()).prompt); await press('KeyE', 1500); await settle(); await news(); await talk(); const l = await look(); if (panel && l.panel !== panel) log('EXPECTED', panel, 'GOT', JSON.stringify(l)); return l; };
  /** Steer to a place at sea with the helm alone. */
  const steer = async (x, z, near = 60, limit = 120000) => { await run(() => { g.world.ai.encounterCooldown = 600; }); const end = Date.now() + limit; while (Date.now() < end) { const s = await run(([x, z]) => { const b = g.body; let e = Math.atan2(x - b.x, z - b.z) - b.heading; return { mode: g.mode, d: Math.hypot(x - b.x, z - b.z), e: Math.atan2(Math.sin(e), Math.cos(e)), v: b.speed, prompt: document.querySelector('#hud-prompt.show,#prompt.show')?.innerText || '' }; }, [x, z]); if (s.mode !== 'sail' || s.d < near) { await keys([]); return s; } await keys(Math.abs(s.e) < 0.08 ? [] : [s.e > 0 ? 'KeyD' : 'KeyA']); await wait(150); } await keys([]); return { slow: true }; };
  const place = (id) => walkTo((i) => g.portVisual.layout.points[i], { arg: id, stop: 2.5 });
  return { run, keys, press, turn, news, look, until, settle, click, buttons, words, begin, walkTo, place, enter, talk, steer, log, T };
}

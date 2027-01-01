// Courting: introduced by the governor, danced with, given a present, asked, and married. Set by script: a warm welcome, a purse and, between evenings, the days.
import { hands } from './lib/hands.mjs';
export default async (kit) => {
  const { shot, wait } = kit; await wait(1200); const h = await hands(kit), { run, press, log } = h, town = process.env.TOWN || 'port_royale';
  await h.begin({}, async (town) => { g.world.player.gold = 6000; g.world.addReputation('England', 30); await window.__GAME__.sailTo(town); }, town); await wait(1500); await press('KeyE'); await h.settle(); await h.news();
  // Something to give her: whatever the market keeps in that line.
  await h.enter('market', 'market'); await h.click('[data-action="market-tab"][data-value="sundries"]'); const gifts = (await h.buttons()).filter((b) => /buy-item=gift/.test(b)); log('gifts', gifts.join(' | ')); await shot('market'); for (const id of [...new Set(gifts.map((b) => b.match(/=(\w+)/)[1]))].slice(0, 3)) await h.click(`[data-action="buy-item"][data-value="${id}"]`); await press('Escape', 700);
  for (let eve = 1; eve <= 6; eve++) {
    await h.enter('governor', 'governor'); await shot(`gov${eve}`); if (eve === 1) log(await h.words()); if (!await h.click('[data-action="call-daughter"]')) return; await h.settle(); await h.news(); await wait(1500); log('evening', eve, JSON.stringify(await h.look())); await shot(`ball${eve}`);
    const end = Date.now() + 260e3; let last = ''; while (Date.now() < end) {
      const s = await run(() => ({ mode: g.mode, panel: g.ui.currentPanel, phase: g.dance?.phase, m: g.dance?.movement, teach: g.dance?.teaching, grace: g.dance?.grace | 0, aff: g.dance?.affection | 0, duel: g.duelTitle })), k = `${s.mode}/${s.panel}/${s.phase}/${s.m}/${s.teach}`; if (k !== last) { last = k; log(JSON.stringify(s)); } await h.news(); if (s.mode === 'port') break;
      if (s.panel === 'dance-dialogue') { await shot(`talk${eve}${s.m}`); log(await h.words()); const i = await run(() => { const o = g.dance.pendingDialogue, b = Math.max(...o.map((x) => x.delta)); return o.findIndex((x) => x.delta === b); }); await h.click(`[data-action="dance-choice"][data-value="${i}"]`); }
      else if (s.panel === 'dance-interlude') { log(await h.words()); if (await run(() => !!document.querySelector('[data-action="dance-gift"]'))) { await h.click('[data-action="dance-gift"]'); await shot(`gift${eve}`); const want = await run(() => { const l = g.dance.daughter.likes; return [...document.querySelectorAll('[data-action="dance-give"]')].map((b) => b.dataset.value).sort((a, b) => b.includes(l) - a.includes(l))[0]; }); await h.click(`[data-action="dance-give"][data-value="${want}"]`); log(await h.words()); } else await h.click('[data-action="dance-continue"]'); }
      else if (s.panel === 'dance-rival') { await shot(`rival${eve}`); await h.click(`[data-action="dance-rival"][data-value="${process.env.RIVAL || 'wit'}"]`); }
      else if (s.panel === 'dance-end') { log(await h.words()); await shot(`end${eve}`); await h.click('[data-action="dance-end"]'); } else if (s.panel === 'proposal') { log(await h.words()); await shot('proposal'); await h.click('[data-action="marry"]'); } else if (s.panel === 'wedding') { log(await h.words()); await shot('wedding'); await wait(1500); await shot('wedding2'); await h.click('[data-action="close-panel"]'); } else await wait(300);
    }
    await h.settle(); await h.news(); const r = await run(() => ({ wed: g.world.player.marriedTo, rel: Object.fromEntries(Object.entries(g.world.relations).filter(([, r]) => r.danced)), fame: g.world.player.fame, mode: g.mode, panel: g.ui.currentPanel, danced: g.world.time.totalDays })); log('after', eve, JSON.stringify(r)); await shot(`after${eve}`); if (r.wed) break; if (r.panel) await press('Escape', 600);
    await run(() => { for (const x of Object.values(g.world.relations)) if (x.lastDance != null) x.lastDance -= 4; });
  }
  // Home again: she has news.
  await h.enter('governor', 'governor'); await shot('home1'); if (await h.click('[data-action="come-home"]')) { await wait(500); log(await h.words()); await shot('home2'); } await press('Escape', 700);
  await press('KeyL', 900); await shot('log'); log(await h.words());
};

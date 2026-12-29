import './render/relief.js';
import './render/lampreach.js';
// Entry point: boot the renderer, world, UI and main loop, and expose the QA
// hooks used by the headless smoke test.
import { Game } from './game/game.js';
import { aground } from './ui/aground.js';
import { turnCoin } from './ui/coin.js';
import * as BABYLON from '@babylonjs/core';
window.BABYLON = BABYLON;
// The boot card carries the same turning seal as the title and the load cards.
turnCoin(document.querySelector('#loading .crest.coin'));

let game = null;
window.__GAME_READY__ = Promise.resolve()
  .then(() => { window.GOLDEN_AGE = game = new Game(document.getElementById('scene')); return game.init(); })
  .then(() => {
    document.getElementById('loading')?.classList.remove('show');
    window.__GAME_BOOTED__ = true;
    return game;
  })
  .catch((err) => {
    console.error('[boot]', err);
    window.__GAME_BOOT_ERROR__ = String(err?.stack || err);
    const loading = document.getElementById('loading');
    if (loading) { loading.classList.add('show'); loading.innerHTML = aground(err); }
    return null;
  });

// Audio contexts require a gesture; resume on the first interaction.
document.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'touch') game?.audio?.start?.(); }, { once: true });
// A finger only counts as a gesture when it is lifted, and a phone may put the sound to sleep again behind a call.
document.addEventListener('pointerup', (e) => { if (e.pointerType !== 'touch') return; const a = game?.audio; a?.start?.(); if (a?.ctx && a.ctx.state !== 'running') a.ctx.resume?.(); });
document.addEventListener('keydown', () => { game?.audio?.start?.(); }, { once: true });

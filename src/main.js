import './render/relief.js';
// Entry point: boot the renderer, world, UI and main loop, and expose the QA
// hooks used by the headless smoke test.
import { Game } from './game/game.js';
import { aground } from './ui/aground.js';
import * as BABYLON from '@babylonjs/core';
window.BABYLON = BABYLON;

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
document.addEventListener('pointerdown', () => { game?.audio?.start?.(); }, { once: true });
document.addEventListener('keydown', () => { game?.audio?.start?.(); }, { once: true });

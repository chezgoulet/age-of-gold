// A phone rings, a tab is put behind another, a pad's battery dies: the game waits instead of sailing on alone.
import { keeps, momentOf } from './resume.js';

/** Put the pause page up if there is anything to pause. Returns whether it did. */
export function standBy(game) {
  if (!game.world || ['title', 'boot', 'retire'].includes(game.mode) || game.uiPaused) return false;
  if (game.crossing) { game._standBy = true; return false; } // as soon as the card lifts
  game._standBy = false; if (game.photoMode) game.togglePhotoMode(); game.openPause(); return true;
}
/** Only for hands on the glass: at a desk another window may be open beside the game on purpose. */
export function watchAway(game, doc = document, win = window) {
  const gone = () => { if (!game.input?.usingTouch) return; if (game.world && !game.crossing && keeps(momentOf(game)) && game.mode !== 'title') game.autosave?.(); standBy(game); };
  doc.addEventListener('visibilitychange', () => { if (doc.hidden) { gone(); if (game.input?.usingTouch) game.audio?.ctx?.suspend?.(); } else if (game.audio?.ctx?.state !== 'running') game.audio?.ctx?.resume?.(); });
  win.addEventListener('pagehide', gone); win.addEventListener('blur', () => { if (!doc.hidden) gone(); });
}

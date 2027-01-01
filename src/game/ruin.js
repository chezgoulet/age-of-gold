// The worst moments of a career, and the question they ask.
import { ruin } from '../sim/endings.js';

const WORDS = {
  death: ['Cold Water', 'You are not young, and the water is very cold. Somebody is holding out a boathook. It would be easy not to take it.', 'Take the boathook', 'Let the sea have you'],
  duel: ['An Old Man\u2019s Fight', 'You used to be quicker than that. The deck is warm, and the noise is going away. Somebody of yours has you by the collar.', 'Get up', 'Lie where you fell'],
  destitution: ['Nothing Left', 'No ship, no consort and nothing in the purse. The men who tow you in will want paying, and the house ashore has a room for people who cannot.', 'Begin again', 'Go to the debtors\u2019 cells'],
  mutiny: ['The Beach', 'The ship goes over the horizon with your chair in it. You have a bottle, a compass and the rest of your life.', 'Walk along the beach', 'Sit down and stay'],
};

/** Ask, if there is anything to ask. `goOn` runs at once when there is not. */
export function face(game, cause, goOn) {
  const kind = ruin(game.world, cause); if (!kind) { goOn(); return null; }
  const [title, text, up, down] = WORDS[cause === 'duel' ? 'duel' : kind], ui = game.ui; game._ruin = { kind, goOn }; game.audio.setMode('tense', 0.3);
  ui.showScreen(`${ui.panelHeader(title, `${game.world.player.name} \u00b7 ${game.world.player.age}`)}<p class="flavor">${text}</p>${ui.actions([{ action: 'ruin', value: 'on', label: up, kind: 'primary' }, { action: 'ruin', value: 'end', label: down }])}`, { id: 'ruin', className: 'mercy-screen', closeable: false });
  return kind;
}
export function answer(game, value) {
  const r = game._ruin; if (!r) return; game._ruin = null; game.ui.hideScreen();
  if (value === 'end') { game._shipLost = false; game.world.flags.ruin = r.kind; game.retire(); } else r.goOn();
}

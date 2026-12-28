// What a player reads when the game cannot start.
const plain = (s) => String(s).replace(/[<>&]/g, '');

export function aground(err) {
  const blind = err?.name === 'NoGraphics';
  return `<div class="loading-inner aground"><div class="crest coin"><img src="./brand/coin.webp" alt="" /></div><h1>AGE OF GOLD</h1>
    <h2>${blind ? 'This browser cannot draw the sea.' : 'The ship could not leave harbour.'}</h2>
    ${blind ? `<p>The game needs WebGPU or WebGL 2, and this browser offers neither.</p>
    <p>Try a current version of Chrome, Edge, Firefox or Safari. If you have one, look in its settings for hardware acceleration and turn it on, then update the graphics driver.</p>`
    : `<p>Reload the page to try again. If it happens every time, the words below say what went wrong.</p>
    <pre translate="no">${plain(err?.stack || err)}</pre>`}
    <p>Your saved careers are not touched.</p></div>`;
}

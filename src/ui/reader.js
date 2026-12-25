// Menus for somebody who listens to them. Off, it does nothing. On, every page
// takes the focus and says its name, prompts are read out, and the running
// numbers of the HUD stop interrupting.
const on = (ui) => !!ui.game?.settings?.data?.screenReader;
const say = (text) => {
  let n = document.getElementById('reader-line'); if (!n) { n = Object.assign(document.createElement('div'), { id: 'reader-line', className: 'sr-only' }); n.setAttribute('role', 'status'); n.setAttribute('aria-live', 'polite'); document.body.appendChild(n); }
  if (n.textContent !== text) n.textContent = text;
};
export const plain = (html) => String(html || '').replace(/<kbd[^>]*>(.*?)<\/kbd>/g, ' $1 ').replace(/<[^>]+>/g, ' ').replace(/&middot;|\u00b7/g, ',').replace(/&[a-z#0-9]+;/g, ' ').replace(/\s+/g, ' ').replace(/ ([,.])/g, '$1').trim();

export function setReader(ui) { const hud = document.getElementById('hud'); hud?.setAttribute('aria-live', on(ui) ? 'off' : 'polite'); if (!on(ui)) document.getElementById('reader-line')?.remove(); }
export function pageOpened(ui, page, again) {
  if (!on(ui) || !page) return; const head = page.querySelector('h1, h2'), tab = page.querySelector('.tab.active');
  for (const t of page.querySelectorAll('.tab')) t.setAttribute('aria-pressed', String(t === tab)); for (const b of page.querySelectorAll('.choice, .era')) b.setAttribute('aria-pressed', String(b.classList.contains('active')));
  for (const s of page.querySelectorAll('.stars, svg, .crest')) s.setAttribute('aria-hidden', 'true');
  if (head) { head.id ||= 'page-title'; ui.overlay.setAttribute('aria-labelledby', head.id); if (!again) { head.tabIndex = -1; head.focus({ preventScroll: true }); } }
}
export function promptRead(ui, html) { if (on(ui)) say(plain(html)); }

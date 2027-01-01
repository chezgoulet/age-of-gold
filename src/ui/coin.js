// The doubloon, the game's mark: rocking in the light on the title page, still
// until its 48 pictures have come, and still for anybody who asked for less motion.
export const COIN = './brand/coin.webp';
const SHEET = './brand/coin-turn.webp', N = 48, ACROSS = 8, SWING = 3.4; // seconds from one side to the other
/** Which picture shows at `t` seconds, over to one side and back. The pictures themselves are eased at the ends. */
export const pictureAt = (t) => { const k = ((t / SWING) + 0.5) % 2; return Math.round((k < 1 ? k : 2 - k) * (N - 1)); };

export function turnCoin(box) {
  if (!box || box._coinTurning) return;
  const canvas = box.querySelector?.('canvas'); if (!canvas || getComputedStyle(canvas).visibility === 'hidden') return;
  box._coinTurning = true;
  const sheet = new Image(); sheet.src = SHEET;
  sheet.decode().then(() => {
    const ctx = canvas.getContext('2d'), w = sheet.width / ACROSS, start = performance.now(); let was = -1; canvas.width = canvas.height = w; box.classList.add('turning');
    const draw = (now) => { if (!canvas.isConnected) return; const i = pictureAt((now - start) / 1000); if (i !== was) { was = i; ctx.clearRect(0, 0, w, w); ctx.drawImage(sheet, (i % ACROSS) * w, Math.floor(i / ACROSS) * w, w, w, 0, 0, w, w); } requestAnimationFrame(draw); };
    requestAnimationFrame(draw);
  }).catch(() => { box._coinTurning = false; }); // the still coin stands
}

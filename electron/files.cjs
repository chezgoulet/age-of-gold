// The game's own files, handed to the window under one fixed address. The address never changes from one version to the
// next, because saves belong to it.
const path = require('node:path');

const SCHEME = 'app', HOST = 'age-of-gold', ORIGIN = `${SCHEME}://${HOST}`;
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.wasm': 'application/wasm',
  '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ktx2': 'image/ktx2', '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json',
  '.ogg': 'audio/ogg', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.woff2': 'font/woff2', '.ttf': 'font/ttf',
};
const typeOf = (file) => TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream';

/** The file behind an address, or null if it is not one of ours. Nothing outside `root` can be asked for. */
function fileFor(url, root) {
  let u; try { u = new URL(url); } catch { return null; }
  if (u.protocol !== `${SCHEME}:` || u.host !== HOST) return null;
  let name; try { name = decodeURIComponent(u.pathname); } catch { return null; }
  if (name.includes('\0') || name.includes('\\')) return null;
  const file = path.resolve(root, `.${name === '/' ? '/index.html' : name}`);
  return file.startsWith(path.resolve(root) + path.sep) ? file : null;
}
/** "bytes=0-99" of so many bytes, as [first, last]; null for the whole; false when it cannot be had. */
function rangeOf(header, size) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(header || ''); if (!m || (!m[1] && !m[2])) return null;
  const from = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2])), to = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  return from > to || from >= size ? false : [from, to];
}
/** May the window go there? Only to the game. */
const isOurs = (url) => { try { const u = new URL(url); return u.protocol === `${SCHEME}:` && u.host === HOST; } catch { return false; } };
/** What the pages may ask of the network: nothing that leaves the machine. */
const staysHome = (url) => /^(app|blob|data|devtools|chrome-extension):/.test(url) && (!url.startsWith('app:') || isOurs(url));
const POLICY = "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval' blob:; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' data: blob:; object-src 'none'; base-uri 'self'; form-action 'none'";

module.exports = { SCHEME, HOST, ORIGIN, POLICY, fileFor, rangeOf, typeOf, isOurs, staysHome };

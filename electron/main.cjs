// The desktop shell: one window round the web build in dist/. It has no network, no telemetry and no way out of the game.
const { app, BrowserWindow, Menu, dialog, protocol, session } = require('electron');
const { readFile } = require('node:fs/promises');
const path = require('node:path');
const { SCHEME, ORIGIN, POLICY, fileFor, rangeOf, typeOf, isOurs, staysHome } = require('./files.cjs');

const ROOT = path.join(__dirname, '..', 'dist'), ICON = path.join(__dirname, '..', 'packaging', 'icons', '256x256.png'), NAME = 'Age of Gold';
app.setName(NAME); if (!app.commandLine.hasSwitch('user-data-dir')) app.setPath('userData', path.join(app.getPath('appData'), NAME)); // where the saves live, whatever the package is called
if (process.platform === 'win32') app.setAppUserModelId('org.chezgoulet.AgeOfGold');

// WebGPU where the driver has it. The game falls back to WebGL2 by itself; --webgl2 starts it there.
if (app.commandLine.hasSwitch('webgl2')) app.commandLine.appendSwitch('disable-features', 'WebGPU,WebGPUService');
else if (process.platform === 'linux') { app.commandLine.appendSwitch('enable-unsafe-webgpu'); app.commandLine.appendSwitch('ignore-gpu-blocklist'); } // without both, Linux offers a processor's imitation of a card, which the game turns down
for (const s of ['disable-background-networking', 'disable-component-update', 'disable-domain-reliability', 'no-pings']) app.commandLine.appendSwitch(s);
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

protocol.registerSchemesAsPrivileged([{ scheme: SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, codeCache: true } }]);

let win = null;
async function serve(request) {
  const file = fileFor(request.url, ROOT); if (!file) return new Response('Not found', { status: 404 });
  let body; try { body = await readFile(file); } catch { return new Response('Not found', { status: 404 }); }
  const headers = { 'content-type': typeOf(file), 'cache-control': 'no-cache', 'accept-ranges': 'bytes', 'x-content-type-options': 'nosniff' }; if (file.endsWith('.html')) headers['content-security-policy'] = POLICY;
  const r = rangeOf(request.headers.get('range'), body.length);
  if (r === false) return new Response(null, { status: 416, headers: { 'content-range': `bytes */${body.length}` } });
  if (r) return new Response(body.subarray(r[0], r[1] + 1), { status: 206, headers: { ...headers, 'content-range': `bytes ${r[0]}-${r[1]}/${body.length}` } });
  return new Response(body, { status: 200, headers });
}
const SAFE = { contextIsolation: true, nodeIntegration: false, sandbox: true, webSecurity: true, spellcheck: false };

/** The only page that may open beside the game is one of the licences. */
function guard(contents) {
  contents.on('will-navigate', (e, url) => { if (!isOurs(url || e.url)) e.preventDefault(); });
  contents.on('will-attach-webview', (e) => e.preventDefault());
  contents.setWindowOpenHandler(({ url }) => (isOurs(url) && new URL(url).pathname.startsWith('/licenses/')
    ? { action: 'allow', overrideBrowserWindowOptions: { width: 760, height: 820, autoHideMenuBar: true, webPreferences: SAFE } } : { action: 'deny' }));
}
function open() {
  win = new BrowserWindow({ width: 1600, height: 900, minWidth: 800, minHeight: 450, backgroundColor: '#0b1622', title: NAME, icon: ICON, autoHideMenuBar: true, show: false, webPreferences: { ...SAFE, backgroundThrottling: true } });
  win.once('ready-to-show', () => win.show()); win.on('page-title-updated', (e) => e.preventDefault()); win.on('closed', () => { win = null; });
  win.webContents.on('render-process-gone', async (_, why) => { // a driver fell over: say so, and offer the way back
    if (!win || why.reason === 'clean-exit') return; const r = await dialog.showMessageBox(win, { type: 'error', title: NAME, message: 'The game stopped unexpectedly.', detail: `Your saves are safe. (${why.reason})`, buttons: ['Start again', 'Quit'] });
    if (r.response === 0) win?.webContents.reload(); else app.quit();
  });
  win.loadURL(`${ORIGIN}/index.html`);
}
/** Alt shows it. No shortcut here is a key of the game's, so none but F11 is given: Ctrl creeps and Q draws a sword. */
function menu() {
  const about = () => dialog.showMessageBox(win, { type: 'info', title: NAME, message: `${NAME} ${app.getVersion()}`, detail: `Electron ${process.versions.electron}, Chromium ${process.versions.chrome}\nSaves are kept in ${app.getPath('userData')}`, buttons: ['Close'] });
  Menu.setApplicationMenu(Menu.buildFromTemplate([{ label: 'Game', submenu: [
    { label: 'Full screen', accelerator: 'F11', click: () => win?.setFullScreen(!win.isFullScreen()) },
    { label: `Version ${app.getVersion()}`, click: about }, { type: 'separator' }, { label: 'Quit', click: () => app.quit() }] }]));
}

if (!app.requestSingleInstanceLock()) app.quit(); // two ships' logs in one drawer would spoil each other
else {
  app.on('second-instance', () => { if (!win) return; if (win.isMinimized()) win.restore(); win.focus(); });
  app.on('web-contents-created', (_, contents) => guard(contents));
  app.on('window-all-closed', () => app.quit());
  app.whenReady().then(() => {
    const s = session.defaultSession, may = new Set(['pointerLock', 'fullscreen', 'screen-wake-lock', 'keyboardLock']);
    protocol.handle(SCHEME, serve);
    s.webRequest.onBeforeRequest((d, done) => done({ cancel: !staysHome(d.url) }));
    s.setPermissionRequestHandler((_, what, done) => done(may.has(what))); s.setPermissionCheckHandler((_, what) => may.has(what));
    s.setSpellCheckerEnabled(false); menu(); open();
  });
}

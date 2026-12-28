import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import { existsSync, readFileSync } from 'node:fs';
import { versionOf } from '../scripts/package.mjs';
import { isPainted, takesCanvases } from '../src/render/scene.js';

const files = createRequire(import.meta.url)('../electron/files.cjs'), read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'), pkg = JSON.parse(read('package.json')), builder = read('electron-builder.yml');

describe('the desktop shell', () => {
  it('keeps one address for good, since the saves belong to it', () => { expect(files.ORIGIN).toBe('app://age-of-gold'); });
  it('serves the game and nothing outside it', () => {
    const at = (u) => files.fileFor(`${files.ORIGIN}${u}`, '/game/dist'); expect(at('/')).toBe('/game/dist/index.html'); expect(at('/assets/a%20b.js?v=1')).toBe('/game/dist/assets/a b.js');
    for (const u of ['/../../etc/passwd', '/%2e%2e/%2e%2e/etc/passwd', '/..%2f..%2fetc/passwd']) { const f = at(u); expect(f === null || f.startsWith('/game/dist/'), u).toBe(true); }
  });
  it('goes nowhere else', () => { expect(files.staysHome(`${files.ORIGIN}/index.html`)).toBe(true); for (const u of ['https://example.com/', 'file:///etc/passwd', 'app://other/', 'javascript:alert(1)']) expect(files.staysHome(u), u).toBe(false); });
  it('lets no page reach the network', () => { expect(files.POLICY).toContain("default-src 'self'"); expect(files.POLICY).not.toMatch(/https?:/); });
  it('is shut in: isolated, without Node, one at a time, and never on a random port', () => { const m = read('electron/main.cjs'); expect(m).toMatch(/contextIsolation:\s*true/); expect(m).toMatch(/nodeIntegration:\s*false/); expect(m).toMatch(/sandbox:\s*true/); expect(m).toContain('requestSingleInstanceLock'); expect(m).not.toMatch(/createServer|\.listen\(/); });
});

describe('the packages', () => {
  it('carry the new name and never the old id', () => { expect(pkg.name).toBe('age-of-gold'); expect(pkg.productName).toBe('Age of Gold'); expect(builder).toContain('appId: org.chezgoulet.AgeOfGold'); expect(builder + JSON.stringify(pkg)).not.toMatch(/goldenage/i); });
  it('carry the licences and an icon at every size', () => { for (const f of ['LICENSE', 'CREDITS.md', 'packaging/THIRD-PARTY-NOTICES.md']) { expect(builder).toContain(f); expect(existsSync(new URL(`../${f}`, import.meta.url)), f).toBe(true); } for (const n of [16, 32, 48, 64, 128, 256, 512]) expect(existsSync(new URL(`../packaging/icons/${n}x${n}.png`, import.meta.url)), String(n)).toBe(true); });
  it('leave the saves alone when the game is taken off', () => { expect(builder).toMatch(/deleteAppDataOnUninstall: false/); });
  it('are named after their tag, and otherwise after nothing released', () => { expect(versionOf('v1.0.0-rc.5', '1.0.0')).toBe('1.0.0-rc.5'); expect(versionOf('', '1.0.0')).toBe('1.0.0-dev'); expect(() => versionOf('main', '1.0.0')).toThrow(); });
});

describe('the stores', () => {
  const snap = read('packaging/snap/snapcraft.yaml'), flat = read('packaging/flatpak/org.chezgoulet.AgeOfGold.yml'), code = (t) => t.replace(/#.*$/gm, '');
  it('get no road to the network', () => { expect(code(snap).match(/plugs: \[(.*)\]/)[1].split(', ')).not.toContain('network'); expect(code(snap)).toContain('confinement: strict'); expect(code(flat)).not.toContain('share=network'); });
  it('get what the game needs: a window, the card, sound and a pad', () => { for (const p of ['desktop', 'opengl', 'wayland', 'x11', 'audio-playback', 'joystick']) expect(snap).toContain(p); for (const p of ['share=ipc', 'socket=wayland', 'socket=fallback-x11', 'socket=pulseaudio', 'device=all']) expect(code(flat)).toContain(p); expect(flat).toContain('org.electronjs.Electron2.BaseApp'); expect(read('packaging/flatpak/age-of-gold.sh')).toContain('zypak-wrapper'); });
  it('show pictures that are there', () => { const seen = [...read('packaging/linux/org.chezgoulet.AgeOfGold.metainfo.xml').matchAll(/main\/(packaging\/screenshots\/[^<]+)</g)].map((m) => m[1]); expect(seen.length).toBeGreaterThan(2); for (const f of seen) expect(existsSync(new URL(`../${f}`, import.meta.url)), f).toBe(true); });
  it('are only ever drafted by the workflow', () => { const w = read('.github/workflows/packages.yml'); expect(w).toMatch(/tags: \['v\*'\]/); expect(w).toContain('workflow_dispatch'); expect(w).toContain('gh release create "$TAG" --draft'); expect(w).toContain('SHA256SUMS.txt'); expect(w).not.toMatch(/snapcraft (upload|push)|--draft=false/); });
});

describe('a card that will not do', () => {
  it('knows a processor pretending to be one', () => { expect(isPainted({ info: { vendor: 'google', architecture: 'swiftshader' } })).toBe(true); expect(isPainted({ info: { isFallbackAdapter: true } })).toBe(true); expect(isPainted({ info: { vendor: 'amd', architecture: 'gcn-4' } })).toBe(false); expect(isPainted({})).toBe(false); });
  it('finds out whether a drawn canvas can be copied', async () => {
    const doc = { createElement: () => ({ getContext: () => ({ fillRect() {} }) }) }, device = (copy, err = null) => ({ createTexture: () => ({ destroy() {} }), pushErrorScope() {}, popErrorScope: async () => err, queue: { copyExternalImageToTexture: copy } });
    expect(await takesCanvases(device(() => {}), doc)).toBe(true); expect(await takesCanvases(device(() => { throw new TypeError('no'); }), doc)).toBe(false); expect(await takesCanvases(device(() => {}, { message: 'bad' }), doc)).toBe(false);
  });
});

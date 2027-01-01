#!/usr/bin/env node
// Builds the web game and wraps it for the desktop.   node scripts/package.mjs linux|win|dir|flatpak|snap   (VERSION=1.0.0-rc.5 to name it)
// Everything lands in release/ with its SHA-256 sums. Nothing is published from here.
import { execFileSync } from 'node:child_process'; import { createHash } from 'node:crypto'; import { cpSync, createReadStream, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

/** "v1.0.0-rc.5" on a tag; otherwise marked as nobody's release, so that no loose build can pass for one. */
export function versionOf(given, base) { const v = (given || '').replace(/^v/, ''); if (!v) return `${base}-dev`; if (!/^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(v)) throw new Error(`Not a version: ${given}`); return v; }
export function notices() {
  const text = (f) => readFileSync(f, 'utf8').trim(), v = (n) => JSON.parse(text(`node_modules/${n}/package.json`)).version;
  return `# Third-party notices\n\nAge of Gold is MIT licensed (LICENSE.age-of-gold.txt). Its art, sound and data are credited in CREDITS.md. The desktop\npackages also contain the software below.\n\n## Electron ${v('electron')} (MIT)\n\nhttps://www.electronjs.org\n\n${text('node_modules/electron/LICENSE')}\n\nChromium, Node.js, FFmpeg and the other parts of Electron are under the licences in LICENSES.chromium.html, beside this file.\n\n## Babylon.js ${v('@babylonjs/core')} (Apache License 2.0)\n\nhttps://www.babylonjs.com, with the glslang and Tint (twgsl) shader translators that it distributes.\n\n${text('node_modules/@babylonjs/core/license.md')}\n`;
}
export const sumOf = (file) => new Promise((ok, no) => { const h = createHash('sha256'); createReadStream(file).on('data', (d) => h.update(d)).on('end', () => ok(h.digest('hex'))).on('error', no); });
export async function sums(dir = 'release') {
  const list = readdirSync(dir).filter((f) => /\.(deb|AppImage|snap|flatpak|exe|zip)$/.test(f)).sort(), lines = []; for (const f of list) lines.push(`${await sumOf(`${dir}/${f}`)}  ${f}`);
  writeFileSync(`${dir}/SHA256SUMS.txt`, `${lines.join('\n')}\n`); return lines;
}
const ID = 'org.chezgoulet.AgeOfGold';
/** Lays out what a store's builder needs in release/<kind>: the unpacked build, the manifest, the desktop entry, the icons. */
export function layOut(kind, version, day = new Date().toISOString().slice(0, 10)) {
  const from = 'release/linux-unpacked', to = `release/${kind}`; if (!existsSync(from)) throw new Error('First: node scripts/package.mjs linux');
  const fill = (f) => readFileSync(f, 'utf8').replaceAll('@VERSION@', version).replaceAll('@DATE@', day).replaceAll('@TYPE@', version.includes('-') ? 'development' : 'stable').replaceAll('@GRADE@', version.includes('-') ? 'devel' : 'stable');
  rmSync(to, { recursive: true, force: true }); const app = kind === 'snap' ? `${to}/files` : to; mkdirSync(app, { recursive: true }); cpSync(from, `${app}/app`, { recursive: true });
  let entry = fill(`packaging/linux/${ID}.desktop`); if (kind === 'snap') entry = entry.replace(/^Icon=.*/m, 'Icon=${SNAP}/meta/gui/icon.png'); writeFileSync(`${app}/${ID}.desktop`, entry); writeFileSync(`${app}/${ID}.metainfo.xml`, fill(`packaging/linux/${ID}.metainfo.xml`));
  if (kind === 'snap') { writeFileSync(`${to}/snapcraft.yaml`, fill('packaging/snap/snapcraft.yaml')); cpSync('packaging/icons/512x512.png', `${to}/icon.png`); }
  else { cpSync(`packaging/flatpak/${ID}.yml`, `${to}/${ID}.yml`); cpSync('packaging/flatpak/age-of-gold.sh', `${to}/age-of-gold.sh`); cpSync('packaging/icons', `${to}/icons`, { recursive: true }); }
  return to;
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const what = process.argv[2], sh = (cmd, ...a) => execFileSync(cmd, a, { stdio: 'inherit', shell: process.platform === 'win32' }), flag = { linux: ['--linux'], win: ['--win'], dir: ['--linux', 'dir'] }[what];
  if (what === 'notices') writeFileSync('packaging/THIRD-PARTY-NOTICES.md', notices());
  else if (what === 'sums') console.log((await sums()).join('\n'));
  else if (what === 'layout') console.log(layOut(process.argv[3], versionOf(process.env.VERSION, JSON.parse(readFileSync('package.json', 'utf8')).version)));
  else if (what === 'flatpak' || what === 'snap') {
    const version = versionOf(process.env.VERSION, JSON.parse(readFileSync('package.json', 'utf8')).version), at = layOut(what, version), run = (cmd, ...a) => execFileSync(cmd, a, { stdio: 'inherit', cwd: at });
    if (what === 'snap') run('snapcraft', 'pack', '--output', `../age-of-gold_${version}_amd64.snap`);
    else { const [cmd, ...pre] = (process.env.FLATPAK_BUILDER || 'flatpak-builder').split(' '); run(cmd, ...pre, '--force-clean', '--disable-rofiles-fuse', '--repo=repo', 'build', `${ID}.yml`); run('flatpak', 'build-bundle', '--runtime-repo=https://flathub.org/repo/flathub.flatpakrepo', 'repo', `../age-of-gold-${version}-x86_64.flatpak`, ID); }
    console.log((await sums()).join('\n'));
  }
  else if (!flag) { console.error('node scripts/package.mjs linux|win|dir|flatpak|snap|notices|sums'); process.exit(2); }
  else {
    const version = versionOf(process.env.VERSION, JSON.parse(readFileSync('package.json', 'utf8')).version); console.log(`Age of Gold ${version}`);
    sh('npx', 'vite', 'build'); writeFileSync('packaging/THIRD-PARTY-NOTICES.md', notices()); sh('npx', 'electron-builder', ...flag, '--publish', 'never', `-c.extraMetadata.version=${version}`); console.log((await sums()).join('\n'));
  }
}

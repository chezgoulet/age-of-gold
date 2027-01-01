import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { version } from '../package.json';

const src = new URL('../src/', import.meta.url), files = readdirSync(src, { recursive: true }).filter((f) => f.endsWith('.js')), read = (f) => readFileSync(new URL(f, src), 'utf8');
describe('the build can be put anywhere', () => {
  it('asks for no file from the root of the web site', () => { // the published game lives under /age-of-gold/
    expect(files.length).toBeGreaterThan(100); for (const f of files) expect(read(f).match(/['"`]\/(assets|audio|src|licenses)\//), f).toBe(null);
  });
  it('carries the shader translators instead of fetching them from the engine’s maker', () => { expect(read('render/scene.js')).toMatch(/initAsync\(\{ jsPath: glslangJs, wasmPath: glslangWasm \}, \{ jsPath: twgslJs, wasmPath: twgslWasm \}\)/); });
  it('shows its version and its licences', () => { const ui = read('ui/ui.js'); expect(version).toMatch(/^\d+\.\d+\.\d+$/); expect(ui).toMatch(/title-foot">.*\$\{version\}/); for (const l of ['licenses/babylonjs.md', 'licenses/age-of-gold.txt', 'licenses/credits.md', 'audio/CREDITS.md']) expect(ui).toContain(l); });
});

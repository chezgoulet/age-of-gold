import { readFileSync, rmSync } from 'node:fs';
import { defineConfig } from 'vite';

// The licences travel with the game; the credits screen links to them.
const LICENCES = { 'age-of-gold.txt': 'LICENSE', 'credits.md': 'CREDITS.md', 'babylonjs.md': 'node_modules/@babylonjs/core/license.md' };
// Kept in public/ for the tools and tests that cut clothes from them; the game never asks for them.
let out = 'dist'; const UNUSED = ['assets/quaternius/characters/outfits'];
const packing = { name: 'packing', apply: 'build', generateBundle() { for (const [name, from] of Object.entries(LICENCES)) this.emitFile({ type: 'asset', fileName: `licenses/${name}`, source: readFileSync(from) }); },
  configResolved(c) { out = c.build.outDir; }, closeBundle() { for (const f of UNUSED) rmSync(`${out}/${f}`, { recursive: true, force: true }); } };

// Relative base keeps every asset URL relative to index.html, so the same
// dist/ works at https://chezgoulet.github.io/age-of-gold/ and from a local
// folder/subpath without rebuilding.
export default defineConfig({
  base: './',
  plugins: [packing],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
  // Whole worlds are built in some tests; a busy machine should not fail them.
  test: { testTimeout: 60000 },
});

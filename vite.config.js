import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';

// The licences travel with the game; the credits screen links to them.
const LICENCES = { 'golden-age.txt': 'LICENSE', 'credits.md': 'CREDITS.md', 'babylonjs.md': 'node_modules/@babylonjs/core/license.md' };
const licences = { name: 'licences', generateBundle() { for (const [name, from] of Object.entries(LICENCES)) this.emitFile({ type: 'asset', fileName: `licenses/${name}`, source: readFileSync(from) }); } };

// Relative base keeps every asset URL relative to index.html, so the same
// dist/ works at https://chezgoulet.github.io/golden-age/ and from a local
// folder/subpath without rebuilding.
export default defineConfig({
  base: './',
  plugins: [licences],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
  // Whole worlds are built in some tests; a busy machine should not fail them.
  test: { testTimeout: 60000 },
});

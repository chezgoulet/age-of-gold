import { defineConfig } from 'vite';

// Relative base keeps every asset URL relative to index.html, so the same
// dist/ works at https://chezgoulet.github.io/golden-age/ and from a local
// folder/subpath without rebuilding.
export default defineConfig({
  base: './',
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
  // Whole worlds are built in some tests; a busy machine should not fail them.
  test: { testTimeout: 60000 },
});

// Build rlv-libs.js: the third-party libraries of the embeddable viewer
// (see embed/libs.js), as a plain script that defines RLV_* globals.
// Runs before vite.embed.config.js (npm run build:embed does both).
//
// RLV_DEBUG=1 gives unminified output; RLV_EMBED_OUT changes the output
// folder (default ccp4_cloud).

import { defineConfig } from 'vite';

export default defineConfig({
  publicDir: false,
  define: {
    'process.env.NODE_ENV': JSON.stringify('production'),
  },
  build: {
    outDir: process.env.RLV_EMBED_OUT || 'ccp4_cloud',
    emptyOutDir: true,       // this build runs first and starts clean
    sourcemap: true,
    minify: !process.env.RLV_DEBUG,
    lib: {
      entry: 'embed/libs.js',
      name: 'RLV_LIBS',
      formats: ['iife'],
      fileName: () => 'rlv-libs.js',
    },
  },
});

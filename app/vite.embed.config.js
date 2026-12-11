// Build the embeddable viewer:
//
//   npm run build:embed        ->  ccp4_cloud/rlv-libs.js    (third-party libraries)
//                                  ccp4_cloud/viewer.js      (RLV code)
//                                  ccp4_cloud/viewer.css
//                                  ccp4_cloud/index.html     (example page)
//   npm run build:embed:debug  ->  the same, unminified
//
// RLV_EMBED_OUT=<folder> writes the files to another folder.
// Each .js also gets a .js.map, so browser DevTools shows the original files.
// rlv-libs.js comes from vite.libs.config.js, which runs first.
// The single-file app is built by vite.config.js.

import { defineConfig } from 'vite';
import { readFileSync } from 'node:fs';
import { execSync } from 'node:child_process';

// Same version label as the app (see vite.config.js).
function appVersion() {
  if (process.env.RLV_VERSION) return process.env.RLV_VERSION;
  try {
    return execSync('git describe --tags --always --dirty', {
      stdio: ['ignore', 'pipe', 'ignore'],
    }).toString().trim();
  } catch {
    return 'dev';
  }
}

// Imports taken from rlv-libs.js (see embed/libs.js) instead of being
// bundled: import path -> global defined by rlv-libs.js.
const LIBRARY_GLOBALS = {
  'three': 'RLV_THREE',
  'three/addons/controls/TrackballControls.js': 'RLV_THREE',
  'jsfive': 'RLV_HDF5',
  '@ygoe/msgpack': 'RLV_MSGPACK',
  'lz4js': 'RLV_LZ4',
};

// Put embed/example.html into the output as index.html.
const copyExample = {
  name: 'rlv-copy-example',
  generateBundle() {
    this.emitFile({
      type: 'asset',
      fileName: 'index.html',
      source: readFileSync('embed/example.html', 'utf8'),
    });
  },
};

export default defineConfig({
  publicDir: false,
  plugins: [copyExample],
  define: {
    __APP_VERSION__: JSON.stringify(appVersion()),
    'process.env.NODE_ENV': JSON.stringify('production'),
  },
  build: {
    outDir: process.env.RLV_EMBED_OUT || 'ccp4_cloud',
    emptyOutDir: false,      // keep rlv-libs.js from the first build
    cssCodeSplit: false,
    sourcemap: true,
    minify: !process.env.RLV_DEBUG,
    lib: {
      entry: 'embed/viewer.js',
      name: 'RLV',
      formats: ['iife'],
      fileName: () => 'viewer.js',
      cssFileName: 'viewer',
    },
    rolldownOptions: {
      external: Object.keys(LIBRARY_GLOBALS),
      output: {
        globals: LIBRARY_GLOBALS,
      },
    },
  },
});

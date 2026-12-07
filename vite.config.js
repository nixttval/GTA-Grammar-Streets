import fs from 'node:fs'; import path from 'node:path';
import { defineConfig } from 'vite';

import { phonePlugin } from './tools/phone-server.js';

// dist/ carries the packed Brisbane binaries (src/data/brisbane/pack.js); the raw .bin twins are for the tools and the
// loader's fallback only, so they are dropped from the deploy (24 MB less; surfaces.bin alone is 18 MB).
const dropRawBins = { name: 'drop-raw-brisbane-bins', apply: 'build', closeBundle() {
  for (const f of ['ground.bin', 'class.bin', 'surfaces.bin']) fs.rmSync(path.join('dist/data/brisbane', f), { force: true });
} };

export default defineConfig({
  plugins: [phonePlugin(), dropRawBins],
  server: { fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**'] }, hmr: false },
  build: { target: 'es2022', chunkSizeWarningLimit: 4000 },
  clearScreen: false,
});

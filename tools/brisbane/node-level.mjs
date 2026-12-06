// Loads the Brisbane level module (src/data/brisbane/index.js) in node: fetch('/data/brisbane/...') is served from
// public/. For tools and tests (bake-street.mjs, test-streetdata.mjs). Files missing from public/ answer 404, so the
// level's optional files (street.bin) are simply absent, as in a browser before the bake.
import fs from 'node:fs'; import path from 'node:path';
const pub = path.join(path.dirname(new URL(import.meta.url).pathname), '../../public');
globalThis.fetch = async (u) => {
  const f = path.join(pub, decodeURIComponent(String(u).replace(/^https?:\/\/[^/]+/, '').split('?')[0]));
  if (!fs.existsSync(f)) return { ok: false, status: 404, json: async () => { throw new Error('404 ' + u); }, arrayBuffer: async () => { throw new Error('404 ' + u); } };
  const b = fs.readFileSync(f);
  return { ok: true, status: 200, json: async () => JSON.parse(b.toString()), arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength),
    body: new Blob([b]).stream() };
};
export const loadLevel = async () => (await import('../../src/data/brisbane/index.js')).level;

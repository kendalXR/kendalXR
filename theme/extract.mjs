// Pulls glyphs, icons and the land map out of npm packages into data.json.
// Only needed when an icon or a font changes: npm install && npm run extract.
import { readFileSync, writeFileSync } from 'node:fs';
import opentype from 'opentype.js';
import { feature } from 'topojson-client';

const nm = p => new URL(`./node_modules/${p}`, import.meta.url);
const text = p => readFileSync(nm(p), 'utf8');

// ---- fonts: ASCII plus the few symbols the theme uses, as 1000-unit paths ----
const CHARS = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join('') + '·—°×áéíóúñ';
const FONTS = {
  b7: '@fontsource/barlow/files/barlow-latin-700-normal.woff',
  b5: '@fontsource/barlow/files/barlow-latin-500-normal.woff',
  m5: '@fontsource/jetbrains-mono/files/jetbrains-mono-latin-500-normal.woff',
};
const fonts = {};
for (const [id, file] of Object.entries(FONTS)) {
  const buf = readFileSync(nm(file));
  const font = opentype.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  const k = 1000 / font.unitsPerEm;
  const glyphs = {}, kern = {};
  const have = [...CHARS].filter(c => font.charToGlyphIndex(c) > 0);
  const missing = [...CHARS].filter(c => !have.includes(c));
  if (missing.length) console.log(`${id}: no glyph for ${missing.join(' ')}`);
  for (const c of have) {
    const g = font.charToGlyph(c);
    glyphs[c] = [Math.round(g.advanceWidth * k), g.getPath(0, 0, 1000).toPathData(0)];
  }
  if (id !== 'm5') for (const a of have) for (const b of have) {
    const v = Math.round(font.getKerningValue(font.charToGlyph(a), font.charToGlyph(b)) * k);
    if (Math.abs(v) >= 8) kern[a + b] = v;
  }
  fonts[id] = { glyphs, kern };
}

// ---- icons ----
const si = n => `simple-icons/icons/${n}.svg`;
const lobe = n => `@lobehub/icons-static-svg/icons/${n}.svg`;
const px = n => `pixelarticons/svg/${n}.svg`;
const ICONS = {
  unity: si('unity'), meta: si('meta'), quest: si('oculus'), blender: si('blender'),
  claudecode: si('claudecode'), kiro: lobe('kiro'), opencv: si('opencv'), llamacpp: px('terminal'),
  aws: lobe('aws'), docker: si('docker'), actions: si('githubactions'), pages: si('github'),
  esp32: si('espressif'), arduino: si('arduino'), sensors: px('thermometer'), proto: px('circuit-board'),
  csharp: 'devicon/icons/csharp/csharp-plain.svg', python: si('python'), typescript: si('typescript'),
  instagram: si('instagram'), tiktok: si('tiktok'), youtube: si('youtube'),
  linkedin: 'devicon/icons/linkedin/linkedin-plain.svg',
  web: px('globe'), user: px('user'), ship: px('ship'), tools: px('tools'), chart: px('chart'),
  link: px('link'), trophy: px('trophy'), radio: px('megaphone'), bug: px('bug'), scale: px('chart-line'),
  gamepad: px('gamepad'), cpu: px('cpu'), cloud: px('cloud'), sparkles: px('sparkles'),
};
const icons = {};
for (const [id, file] of Object.entries(ICONS)) {
  const svg = text(file);
  const [, , w, h] = svg.match(/viewBox="([^"]+)"/)[1].split(/\s+/).map(Number);
  icons[id] = { w, h, d: [...svg.matchAll(/<path[^>]*?\sd="([^"]+)"/g)].map(m => m[1]), eo: /evenodd/.test(svg) || undefined };
  if (!icons[id].d.length) throw new Error(`${file}: no paths`);
}

// ---- land mask: 360 x 180 bits, row 0 = 90N, column 0 = 180W (Natural Earth 110m) ----
const topo = JSON.parse(text('world-atlas/land-110m.json'));
const rings = feature(topo, topo.objects.land).features.flatMap(f => f.geometry.coordinates).flat()
  // Fiji straddles the antimeridian and would paint a stripe around the whole planet.
  .filter(r => { const x = r.map(p => p[0]); return Math.max(...x) - Math.min(...x) < 350 || Math.abs(r[0][1]) > 40; });
const bits = new Uint8Array(360 * 180 / 8);
for (let row = 0; row < 180; row++) {
  const lat = 89.5 - row, xs = [];
  for (const r of rings) for (let i = 1; i < r.length; i++) {
    const [x1, y1] = r[i - 1], [x2, y2] = r[i];
    if ((y1 > lat) !== (y2 > lat)) xs.push(x1 + (lat - y1) / (y2 - y1) * (x2 - x1));
  }
  xs.sort((a, b) => a - b);
  for (let i = 0; i + 1 < xs.length; i += 2) for (let col = 0; col < 360; col++) {
    const lon = col - 179.5;
    if (lon >= xs[i] && lon < xs[i + 1]) { const n = row * 360 + col; bits[n >> 3] |= 128 >> (n & 7); }
  }
}

writeFileSync(new URL('./data.json', import.meta.url), JSON.stringify({ fonts, icons, land: Buffer.from(bits).toString('base64') }));

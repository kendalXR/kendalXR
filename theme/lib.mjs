// Shared drawing kit for the profile theme. No dependencies: the daily stats workflow imports it too.
import { readFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

export const data = JSON.parse(readFileSync(new URL('./data.json', import.meta.url), 'utf8'));

export const C = {
  bg: '#000000', ink: '#ffffff', dim: '#a9bfc2', cyan: '#7fe0e8', deep: '#33ccd7',
  // One light for every solid in the theme: top lit, front in half shade, side in shadow.
  top: '#8fe9f0', front: '#2a97a1', side: '#12555c',
  plateTop: '#0a1416', plateFront: '#060d0e', plateSide: '#030708',
};

export const f1 = n => String(+n.toFixed(1));
export const f2 = n => String(+n.toFixed(2));
export const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const poly = (pts, attrs = '') => `<path d="M${pts.map(p => p.map(f1).join(' ')).join('L')}Z"${attrs && ' ' + attrs}/>`;

// Mixes two #rrggbb colors; t = 0 gives a, t = 1 gives b.
export const mix = (a, b, t) => '#' + [1, 3, 5].map(i => {
  const [x, y] = [a, b].map(h => parseInt(h.slice(i, i + 2), 16));
  return Math.round(x + (y - x) * t).toString(16).padStart(2, '0');
}).join('');

// An SVG document that stores each glyph and icon once and reuses it.
export class Doc {
  constructor(w, h, label) { Object.assign(this, { w, h, label, defs: new Map(), css: [], body: [] }); }
  add(...s) { this.body.push(...s); return this; }
  style(...s) { this.css.push(...s); return this; }
  def(id, markup) { if (!this.defs.has(id)) this.defs.set(id, markup); return id; }

  width(str, { font = 'b5', size = 16, track = 0 } = {}) {
    const { glyphs, kern } = data.fonts[font];
    let x = 0;
    [...str].forEach((c, i, a) => { x += glyphs[c][0] + (kern[c + a[i + 1]] || 0) + track * 1000 / size; });
    return x * size / 1000 - track;
  }

  // Text as outlines: looks the same on every system, since an <img> cannot load web fonts.
  text(str, x, y, o = {}) {
    const { font = 'b5', size = 16, track = 0, fill = C.ink, anchor = 'start', attrs = '', each } = o;
    const { glyphs, kern } = data.fonts[font];
    const w = this.width(str, o), x0 = anchor === 'middle' ? x - w / 2 : anchor === 'end' ? x - w : x;
    let pen = 0;
    const uses = [...str].map((c, i, a) => {
      if (!glyphs[c]) throw new Error(`No glyph for "${c}" in ${font}; add it to extract.mjs`);
      const at = pen; pen += glyphs[c][0] + (kern[c + a[i + 1]] || 0) + track * 1000 / size;
      if (c === ' ') return '';
      const id = this.def(`${font}-${c.codePointAt(0).toString(36)}`, `<path id="${font}-${c.codePointAt(0).toString(36)}" d="${glyphs[c][1]}"/>`);
      return `<use href="#${id}"${at ? ` x="${Math.round(at)}"` : ''}${each ? ' ' + each(i) : ''}/>`;
    }).join('');
    return `<g fill="${fill}" transform="translate(${f1(x0)} ${f1(y)})scale(${+(size / 1000).toFixed(4)})"${attrs && ' ' + attrs}>${uses}</g>`;
  }

  // Icon id, normalized so that it fits a 24 x 24 box centered on 0,0.
  icon(name) {
    const ic = data.icons[name];
    const k = 24 / Math.max(ic.w, ic.h);
    return this.def(`i-${name}`, `<g id="i-${name}" transform="scale(${+k.toFixed(4)})translate(${-ic.w / 2} ${-ic.h / 2})"${ic.eo ? ' fill-rule="evenodd"' : ''}>${ic.d.map(d => `<path d="${d}"/>`).join('')}</g>`);
  }

  toString() {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${this.w} ${this.h}" width="${this.w}" height="${this.h}" role="img" aria-label="${esc(this.label)}">
<style>${this.css.join('\n')}
@media (prefers-reduced-motion:reduce){*{animation:none!important}}</style>
<defs>${[...this.defs.values()].join('')}</defs>
${this.body.join('\n')}
</svg>
`;
  }
}

// Orthographic camera. World: x to the right, y toward the viewer, z up. Angles in degrees.
export function camera({ yaw = 45, pitch = 35.264, scale = 1, ox = 0, oy = 0 }) {
  const a = yaw * Math.PI / 180, b = pitch * Math.PI / 180;
  const [ca, sa, cb, sb] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b)];
  const P = (x, y, z = 0) => [ox + scale * (x * ca - y * sa), oy + scale * ((x * sa + y * ca) * sb - z * cb)];
  // Side wall that faces the camera besides the front one: +x when yaw > 0, -x when yaw < 0.
  const right = sa > 0;
  const box = (x, y, z, w, d, h, { top = C.top, front = C.front, side = C.side, attrs = '' } = {}) => {
    const sx = right ? x + w : x;
    return poly([P(x, y + d, z), P(x + w, y + d, z), P(x + w, y + d, z + h), P(x, y + d, z + h)], `fill="${front}"${attrs}`)
      + poly([P(sx, y, z), P(sx, y + d, z), P(sx, y + d, z + h), P(sx, y, z + h)], `fill="${side}"${attrs}`)
      + poly([P(x, y, z + h), P(x + w, y, z + h), P(x + w, y + d, z + h), P(x, y + d, z + h)], `fill="${top}"${attrs}`);
  };
  // Matrix that lays flat artwork, k world units per artwork unit, on the horizontal plane at x, y, z.
  const floor = (x, y, z, k = 1) => {
    const [e, f] = P(x, y, z), s = scale * k;
    return `matrix(${[s * ca, s * sa * sb, -s * sa, s * ca * sb, e, f].map(f2).join(' ')})`;
  };
  return { P, box, floor, up: scale * cb };
}

// Same shape repeated toward the back, then the lit face: a solid extrusion of any outline.
export const extrude = (shape, { depth, dx, dy, far = C.side, near = C.front, face = C.ink }) =>
  Array.from({ length: depth }, (_, i) => depth - i).map(i => `<g fill="${mix(near, far, depth > 1 ? (i - 1) / (depth - 1) : 0)}" transform="translate(${f2(i * dx)} ${f2(i * dy)})">${shape}</g>`).join('')
  + `<g fill="${face}">${shape}</g>`;

export const card = (w, h, r = 16) => `<rect width="${w}" height="${h}" rx="${r}" fill="${C.bg}"/><rect x=".5" y=".5" width="${w - 1}" height="${h - 1}" rx="${r - .5}" fill="none" stroke="${C.cyan}" stroke-opacity=".22"/>`;

// Small deterministic random generator, so a rebuild gives the same file.
export const random = seed => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

// Palette PNG (up to 16 colors, color 0 transparent) as a data URI.
export function png(w, h, pixels, palette) {
  const table = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ n >>> 1 : n >>> 1; return n >>> 0; });
  const crc = b => { let c = 0xffffffff; for (const v of b) c = table[(c ^ v) & 255] ^ c >>> 8; return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, body) => {
    const t = Buffer.concat([Buffer.from(type), body]), out = Buffer.alloc(t.length + 8);
    out.writeUInt32BE(body.length); t.copy(out, 4); out.writeUInt32BE(crc(t), t.length + 4); return out;
  };
  const head = Buffer.alloc(13); head.writeUInt32BE(w); head.writeUInt32BE(h, 4); head.set([4, 3, 0, 0, 0], 8);
  const stride = Math.ceil(w / 2), raw = Buffer.alloc((stride + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) raw[y * (stride + 1) + 1 + (x >> 1)] |= pixels[y * w + x] << (x & 1 ? 0 : 4);
  const colors = Buffer.from(palette.flatMap(c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16))));
  const file = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('PLTE', colors), chunk('tRNS', Buffer.from([0])), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
  return `data:image/png;base64,${file.toString('base64')}`;
}

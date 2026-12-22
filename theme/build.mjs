// Draws every static piece of the profile theme into ../assets. Run: node build.mjs
// The cards with live numbers (stats, languages, skyline) come from ../.github/scripts/stats.mjs.
import { writeFileSync } from 'node:fs';
import { C, Doc, camera, card, data, extrude, f1, f2, mix, png, poly, random } from './lib.mjs';

const save = (name, doc) => {
  const out = String(doc);
  writeFileSync(new URL(`../assets/${name}.svg`, import.meta.url), out);
  console.log(`${name}.svg`.padEnd(22), `${(out.length / 1024).toFixed(1)} KB`);
};

// ---------------------------------------------------------------- planets
// Each planet is a real sphere, sampled per pixel for every step of its rotation and dithered to a
// small palette. The frames sit side by side in one PNG and CSS steps() plays them.
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(v => (v + .5) / 16);
const LIGHT = (() => { const v = [-.62, -.5, .6], n = Math.hypot(...v); return v.map(c => c / n); })();

function planet({ radius: R, frames, tilt, ramps, surface, rim }) {
  const size = R * 2 + 2, W = size * frames, pixels = new Uint8Array(W * size);
  const palette = ['#000000', ...ramps.flat(), rim];
  const start = ramps.map((_, i) => 1 + ramps.slice(0, i).reduce((a, r) => a + r.length, 0));
  const [ct, st] = [Math.cos(tilt), Math.sin(tilt)];
  for (let py = 0; py < size; py++) for (let px = 0; px < size; px++) {
    const x = (px + .5 - size / 2) / R, y = (py + .5 - size / 2) / R, rr = x * x + y * y;
    if (rr > 1) {
      // One pixel of atmosphere on the lit side.
      if (Math.sqrt(rr) < 1 + 1 / R && x * LIGHT[0] + y * LIGHT[1] > .12) for (let f = 0; f < frames; f++) pixels[py * W + f * size + px] = palette.length - 1;
      continue;
    }
    const z = Math.sqrt(1 - rr), lit = Math.max(0, x * LIGHT[0] + y * LIGHT[1] + z * LIGHT[2]);
    const ax = x * ct + y * st, ay = -x * st + y * ct; // undo the axial tilt
    const lat = Math.asin(Math.max(-1, Math.min(1, -ay))) * 180 / Math.PI, lon0 = Math.atan2(ax, z) * 180 / Math.PI;
    for (let f = 0; f < frames; f++) {
      const lon = ((lon0 - f * 360 / frames + 540) % 360 + 360) % 360 - 180;
      const [m, gain = 1] = surface(lat, lon), n = ramps[m].length;
      const level = Math.min(n - 1, Math.floor(Math.pow(lit, .85) * gain * (n - .4) + (BAYER[(py & 3) * 4 + (px & 3)] - .5) * .9));
      pixels[py * W + f * size + px] = start[m] + Math.max(0, level);
    }
  }
  return { size, frames, uri: png(W, size, pixels, palette) };
}

const mask = Buffer.from(data.land, 'base64');
const isLand = (lat, lon) => { const n = Math.min(179, Math.floor(90 - lat)) * 360 + Math.min(359, Math.floor(lon + 180)); return mask[n >> 3] & (128 >> (n & 7)); };

// Value noise that wraps around in longitude; gives Mars its dark plains.
const lattice = (() => { const r = random(7), t = Array.from({ length: 24 * 13 }, r); return (i, j) => t[Math.max(0, Math.min(12, j)) * 24 + ((i % 24) + 24) % 24]; })();
const noise = (lat, lon, k) => {
  const u = (lon + 180) / 15 * k, v = (lat + 90) / 15 * k, i = Math.floor(u), j = Math.floor(v), s = t => t * t * (3 - 2 * t), a = s(u - i), b = s(v - j);
  return (lattice(i, j) * (1 - a) + lattice(i + 1, j) * a) * (1 - b) + (lattice(i, j + 1) * (1 - a) + lattice(i + 1, j + 1) * a) * b;
};

const SANTA_CRUZ = [-17.8, -63.2];
const earth = (radius, frames, marker) => planet({
  radius, frames, tilt: .3, rim: C.cyan,
  ramps: [
    ['#010506', '#04191d', '#07333a', '#0c5059', '#13707b'],
    ['#041114', '#12454c', '#2a8791', '#69c9d2', '#c4f4f7'],
    ['#1a3438', '#8fc3c8', '#ffffff'],
  ],
  surface: (lat, lon) => {
    if (marker && Math.hypot(lat - SANTA_CRUZ[0], (lon - SANTA_CRUZ[1]) * .95) < marker) return [2, 9];
    if (lat > 78 || lat < -66) return [2];
    return isLand(lat, lon) ? [lat > 60 && lon > -58 && lon < -18 ? 2 : 1, 1.02] : [0];
  },
});
const mars = (radius, frames) => planet({
  radius, frames, tilt: .42, rim: '#e0916a',
  ramps: [['#0d0403', '#341009', '#6b2313', '#a5432a', '#d1744f'], ['#080302', '#210b07', '#471a10', '#732d1c'], ['#3b2b28', '#f3e4dd']],
  surface: (lat, lon) => lat > 76 || lat < -80 ? [2] : [noise(lat, lon, 1) * .7 + noise(lat, lon + 40, 1) * .3 > .56 ? 1 : 0],
});

// Places a planet centered on cx, cy; `k` is the size of one pixel of its artwork.
function putPlanet(doc, id, p, cx, cy, k, seconds) {
  const s = p.size;
  doc.style(`.${id}{animation:${id} ${seconds}s steps(${p.frames}) infinite}@keyframes ${id}{to{transform:translateX(-${p.frames * s}px)}}`);
  return `<svg x="${f1(cx - s * k / 2)}" y="${f1(cy - s * k / 2)}" width="${s * k}" height="${s * k}" viewBox="0 0 ${s} ${s}"><image class="${id}" width="${p.frames * s}" height="${s}" href="${p.uri}" preserveAspectRatio="none" image-rendering="optimizeSpeed" style="image-rendering:pixelated"/></svg>`;
}

// Three sheets of stars that drift at different speeds, so the nearest one reads as closer.
function starfield(doc, w, h, seed, counts = [70, 34, 14]) {
  const r = random(seed);
  return counts.map((n, l) => {
    const s = l + 1, id = `st${l}`;
    const pts = Array.from({ length: n }, () => [Math.floor(r() * w), Math.floor(r() * h)]);
    const d = [0, w].map(o => pts.map(([x, y]) => `M${x + o} ${y}h${s}v${s}h-${s}z`).join('')).join('');
    doc.style(`.${id}{animation:${id} ${[260, 150, 80][l]}s linear infinite}@keyframes ${id}{to{transform:translateX(-${w}px)}}`);
    return `<path class="${id}" d="${d}" fill="${[C.dim, C.cyan, C.ink][l]}" fill-opacity="${[.45, .6, .85][l]}"/>`;
  }).join('');
}

// ---------------------------------------------------------------- hero
{
  const W = 1200, H = 400;
  const doc = new Doc(W, H, 'Daniel Lozano, KendalXR. Mixed reality on Meta Quest 3 and AI on AWS. A pixel Earth turns in 3D with its moon in orbit; Santa Cruz, Bolivia, is lit, and Mars waits in the distance.');
  doc.def('clip', `<clipPath id="clip"><rect width="${W}" height="${H}" rx="18"/></clipPath>`);
  doc.def('halo', `<radialGradient id="halo"><stop offset=".55" stop-color="${C.deep}" stop-opacity=".2"/><stop offset="1" stop-color="${C.deep}" stop-opacity="0"/></radialGradient>`);
  const cx = 944, cy = 200;

  // The moon runs a tilted circular orbit seen almost edge-on; it is drawn twice, behind and in front.
  const orbit = { r: 226, open: .2, roll: -.24 }, N = 48;
  const at = t => {
    const a = t * 2 * Math.PI, x = orbit.r * Math.cos(a), y = orbit.r * orbit.open * Math.sin(a);
    return { x: x * Math.cos(orbit.roll) - y * Math.sin(orbit.roll), y: x * Math.sin(orbit.roll) + y * Math.cos(orbit.roll), near: Math.sin(a) };
  };
  const frames = Array.from({ length: N + 1 }, (_, i) => { const p = at(i / N); return `${f2(i / N * 100)}%{transform:translate(${f1(p.x)}px,${f1(p.y)}px) scale(${f2(1 + p.near * .22)})}`; }).join('');
  doc.style(`.moon{animation:orbit 20s linear infinite}@keyframes orbit{${frames}}`,
    `.near{animation:near 20s step-end infinite}@keyframes near{0%{opacity:1}50%{opacity:0}}`,
    `.far{opacity:0;animation:far 20s step-end infinite}@keyframes far{0%{opacity:0}50%{opacity:1}}`);
  const moon = planet({ radius: 5, frames: 1, tilt: 0, rim: C.ink, ramps: [['#0b1416', '#3d5054', '#8ea3a6', '#dfeaec']], surface: (a, b) => [0, noise(a, b, 1) > .6 ? .75 : 1] });
  doc.def('moon', `<image id="moon" x="-24" y="-24" width="48" height="48" href="${moon.uri}" image-rendering="optimizeSpeed" style="image-rendering:pixelated"/>`);
  const rest = at(.13), moonAt = side => `<g class="${side}"><g class="moon" transform="translate(${f1(rest.x)} ${f1(rest.y)})"><use href="#moon"/></g></g>`;
  const arc = (from, to) => { const p = Array.from({ length: 41 }, (_, i) => at(from + (to - from) * i / 40)); return `<path d="M${p.map(q => `${f1(q.x)} ${f1(q.y)}`).join('L')}" fill="none" stroke="${C.cyan}" stroke-width="2" stroke-dasharray="3 9" stroke-opacity="${from ? .3 : .75}"/>`; };

  // Title: a stack of outlines. Swinging the back layers turns it like a solid sign.
  const DEPTH = 13;
  doc.style(`.sway{animation:sway 9s ease-in-out infinite alternate}@keyframes sway{from{transform:translateX(calc(var(--x)*-1))}to{transform:translateX(var(--x))}}`);
  const title = fill => doc.text('Daniel Lozano', 62, 206, { font: 'b7', size: 106, fill });
  const layers = Array.from({ length: DEPTH }, (_, i) => DEPTH - i).map(i => `<g transform="translate(0 ${f2(i * .62)})"><g class="sway" style="--x:${f2(i * .8)}px">${title(mix(C.front, '#062227', (i - 1) / (DEPTH - 1)))}</g></g>`).join('');

  // Three lines typed in turn. Every glyph has its own delay inside one 15 s loop.
  const LINES = ['AI that works next to you', 'Learning AWS in public', 'From Santa Cruz, Bolivia, to Mars'], LOOP = 15;
  doc.style(`.g{opacity:0;animation:type ${LOOP}s step-end infinite}@keyframes type{0%{opacity:1}21%{opacity:0}}`,
    `.caret{animation:caret 1s step-end infinite}@keyframes caret{50%{opacity:0}}`,
    `@media (prefers-reduced-motion:reduce){.l0 .g{opacity:1}}`);
  const typed = LINES.map((s, l) => `<g class="l${l}">${doc.text(s, 92, 318, { font: 'm5', size: 21, fill: C.cyan, each: i => `class="g" style="animation-delay:${f2(l * LOOP / 3 + i * .045 - LOOP)}s"` })}</g>`).join('');

  doc.add(`<g clip-path="url(#clip)"><rect width="${W}" height="${H}" fill="${C.bg}"/>`,
    starfield(doc, W, H, 11),
    putPlanet(doc, 'mars', mars(9, 60), 1134, 330, 3, 26),
    `<circle cx="${cx}" cy="${cy}" r="206" fill="url(#halo)"/>`,
    `<g transform="translate(${cx} ${cy})">${arc(.5, 1)}${moonAt('far')}</g>`,
    putPlanet(doc, 'earth', earth(35, 120, 3.4), cx, cy, 4, 30),
    `<g transform="translate(${cx} ${cy})">${arc(0, .5)}${moonAt('near')}</g>`,
    doc.text('KENDALXR', 66, 96, { font: 'm5', size: 20, track: 7, fill: C.cyan }),
    layers, title(C.ink),
    doc.text('Mixed reality on Meta Quest 3 · AI on AWS', 65, 268, { size: 29, fill: '#d5e3e5' }),
    `<g class="caret">${doc.text('>', 66, 318, { font: 'm5', size: 21, fill: C.ink })}</g>`, typed, '</g>');
  save('hero', doc);
}

// ---------------------------------------------------------------- isometric keys
// A key with its icon raised on the top face. All keys share one timeline: the wave of presses.
const KEY = { top: '#13272b', front: '#0b1719', side: '#060d0f' };
function key(doc, name, cx, cy, s, { delay = 0, loop = 12 } = {}) {
  const cam = camera({ yaw: 32, pitch: 50, scale: s, ox: cx, oy: cy }), h = .3, b = .1;
  const icon = doc.icon(name), k = .64 / 24;
  const lift = Array.from({ length: 4 }, (_, i) => `<use href="#${icon}" fill="${i === 3 ? '#f2fdfe' : mix(C.side, C.front, i / 2)}" transform="${cam.floor(0, 0, h + i * .022, k)}"/>`).join('');
  const top = [[-.5, -.5], [.5, -.5], [.5, .5], [-.5, .5]].map(([x, y]) => cam.P(x, y, h));
  return `<g>${cam.box(-.5 - b, -.5 - b, -.1, 1 + 2 * b, 1 + 2 * b, .1, { top: C.plateTop, front: C.plateFront, side: C.plateSide, attrs: ` stroke="${C.cyan}" stroke-opacity=".16" stroke-width=".8"` })}
<g class="key" style="animation-delay:${f2(delay - loop)}s">${cam.box(-.5, -.5, 0, 1, 1, h, { ...KEY, attrs: ` stroke="${C.cyan}" stroke-opacity=".38" stroke-width=".9" stroke-linejoin="round"` })}${poly(top, `class="lit" style="animation-delay:${f2(delay - loop)}s" fill="${C.deep}" fill-opacity="0"`)}${lift}</g></g>`;
}
const keyStyle = (doc, sink, loop = 12) => doc.style(`.key{animation:key ${loop}s ease-in-out infinite}@keyframes key{0%,9%,100%{transform:none}3%{transform:translateY(${sink}px)}}`,
  `.lit{animation:lit ${loop}s ease-out infinite}@keyframes lit{0%,14%,100%{fill-opacity:0}3%{fill-opacity:.7}}`);

// ---------------------------------------------------------------- how I work
{
  const doc = new Doc(880, 148, 'How I work. Built in public: learning AWS out loud. Failures published: not just the wins. Measured and reproducible: real data, real hardware.');
  keyStyle(doc, 6);
  doc.add(card(880, 148));
  const items = [['radio', 'Built in public', 'learning AWS out loud'], ['bug', 'Failures published', 'not just the wins'], ['scale', 'Measured, reproducible', 'real data, real hardware']];
  const big = { font: 'b7', size: 18.5 }, small = { size: 14.5, fill: C.dim }, KEY_W = 104;
  const widths = items.map(([, a, b]) => KEY_W + Math.max(doc.width(a, big), doc.width(b, small)));
  const gap = (880 - 2 * 28 - widths.reduce((a, b) => a + b)) / 2;
  items.forEach(([icon, a, b], i) => {
    const x = 28 + widths.slice(0, i).reduce((s, w) => s + w + gap, 0);
    doc.add(key(doc, icon, x + 46, 80, 56, { delay: i * 1.2 }), doc.text(a, x + KEY_W, 72, big), doc.text(b, x + KEY_W, 95, small));
  });
  save('principles', doc);
}

// ---------------------------------------------------------------- stack
{
  const COLS = [
    ['XR', ['unity', 'Unity 6'], ['meta', 'Meta XR SDK'], ['quest', 'Meta Quest 3'], ['blender', 'Blender']],
    ['AI', ['claudecode', 'Claude Code'], ['kiro', 'Kiro'], ['opencv', 'OpenCV'], ['llamacpp', 'llama.cpp']],
    ['Cloud', ['aws', 'AWS'], ['docker', 'Docker'], ['actions', 'GitHub Actions'], ['pages', 'GitHub Pages']],
    ['Hardware', ['esp32', 'ESP32'], ['arduino', 'Arduino'], ['sensors', 'Sensors'], ['proto', 'Prototyping']],
  ];
  const CODE = [['csharp', 'C#'], ['python', 'Python'], ['typescript', 'TypeScript']];
  const doc = new Doc(880, 424, `Tech stack. ${COLS.map(([t, ...k]) => `${t}: ${k.map(i => i[1]).join(', ')}`).join('. ')}. Code: ${CODE.map(i => i[1]).join(', ')}. Next: AWS Cloud Practitioner.`);
  keyStyle(doc, 5);
  doc.add(card(880, 424));
  const X = c => 54 + c * 212, rule = (x, y, w) => `<rect x="${x}" y="${y}" width="${w}" height="1" fill="${C.cyan}" fill-opacity=".28"/>`;
  COLS.forEach(([title, ...keys], c) => {
    doc.add(doc.text(title, X(c) - 28, 40, { font: 'b7', size: 19 }), rule(X(c) - 28, 52, 188));
    keys.forEach(([icon, label], r) => doc.add(key(doc, icon, X(c), 92 + r * 66, 42, { delay: c * .55 + r * .4 }), doc.text(label, X(c) + 42, 95 + r * 66, { size: 16.5, fill: '#e2eef0' })));
  });
  doc.add(rule(26, 340, 824));
  CODE.forEach(([icon, label], c) => doc.add(key(doc, icon, X(c), 384, 42, { delay: 4 + c * .55 }), doc.text(label, X(c) + 42, 387, { size: 16.5, fill: '#e2eef0' })));
  doc.add(doc.text('Next', X(3) - 28, 377, { size: 14, fill: C.dim }), doc.text('AWS Cloud Practitioner', X(3) - 28, 399, { font: 'b7', size: 17, fill: C.cyan }));
  save('stack', doc);
}

// ---------------------------------------------------------------- links, as front-facing keys
for (const [id, icon, label] of [['web', 'web', 'Website'], ['linkedin', 'linkedin', 'LinkedIn'], ['instagram', 'instagram', 'Instagram'], ['tiktok', 'tiktok', 'TikTok'], ['youtube', 'youtube', 'Demo reel']]) {
  const H = 52, D = 7, doc = new Doc(10, H, label);
  const w = Math.round(66 + doc.width(label, { font: 'b7', size: 17 })); doc.w = w;
  const cap = (y, fill, extra = '') => `<rect x="1" y="${y}" width="${w - 2}" height="${H - D - 2}" rx="11" fill="${fill}"${extra}/>`;
  doc.add(...Array.from({ length: D }, (_, i) => cap(1 + D - i, mix(C.front, C.side, 1 - i / D))),
    cap(1, C.bg, ` stroke="${C.cyan}" stroke-width="1.5"`),
    `<g transform="translate(28 22.5)">${extrude(`<use href="#${doc.icon(icon)}" transform="scale(.8)"/>`, { depth: 3, dx: .6, dy: .6, face: C.cyan })}</g>`,
    doc.text(label, 48, 28.5, { font: 'b7', size: 17 }));
  save(`btn-${id}`, doc);
}

// ---------------------------------------------------------------- section icons
// Pixel icons extruded and swinging. The cyan face keeps them visible on light GitHub too.
for (const [id, icon] of [['about', 'user'], ['projects', 'gamepad'], ['stack', 'cpu'], ['stats', 'chart'], ['connect', 'link']]) {
  const doc = new Doc(36, 38, ''), D = 7;
  doc.style(`.sway{animation:sway 5s ease-in-out infinite alternate}@keyframes sway{from{transform:translateX(calc(var(--x)*-1))}to{transform:translateX(var(--x))}}`);
  const use = `<use href="#${doc.icon(icon)}"/>`;
  doc.add(`<g transform="translate(18 12.5)">${Array.from({ length: D }, (_, i) => D - i).map(i => `<g transform="translate(0 ${f2(i * .5)})"><g class="sway" style="--x:${f2(i * .6)}px" fill="${mix(C.front, C.side, i / D)}">${use}</g></g>`).join('')}<g fill="${C.deep}">${use}</g></g>`);
  save(`h-${id}`, doc);
}

// ---------------------------------------------------------------- footer
{
  const W = 1200, H = 150, doc = new Doc(W, H, 'Earth and Mars joined by a dotted route. Build it, measure it, publish it.');
  doc.def('clip', `<clipPath id="clip"><rect width="${W}" height="${H}" rx="18"/></clipPath>`);
  const at = t => [150 + 900 * t, 92 - 58 * Math.sin(Math.PI * t)], N = 44;
  const LOOP = 9;
  doc.style(`.hop{animation:hop ${LOOP}s linear infinite}@keyframes hop{0%{fill:${C.ink};fill-opacity:1}14%,100%{fill:${C.cyan};fill-opacity:.28}}`);
  const dots = Array.from({ length: N + 1 }, (_, i) => { const [x, y] = at(i / N); return `<rect class="hop" x="${f1(x - 3)}" y="${f1(y - 3)}" width="6" height="6" fill="${C.cyan}" fill-opacity=".4" style="animation-delay:${f2(i / N * LOOP * .86 - LOOP)}s"/>`; }).join('');
  const line = 'Build it, measure it, publish it.', type = fill => doc.text(line, W / 2, 106, { font: 'b7', size: 34, fill, anchor: 'middle' });
  doc.add(`<g clip-path="url(#clip)"><rect width="${W}" height="${H}" fill="${C.bg}"/>`, starfield(doc, W, H, 23, [40, 18, 6]), dots,
    putPlanet(doc, 'earth', earth(13, 60), 88, 84, 3, 26), putPlanet(doc, 'mars', mars(11, 60), 1112, 84, 3, 26),
    ...Array.from({ length: 5 }, (_, i) => `<g transform="translate(0 ${5 - i})">${type(mix(C.front, C.side, (4 - i) / 4))}</g>`), type(C.ink), '</g>');
  save('footer', doc);
}

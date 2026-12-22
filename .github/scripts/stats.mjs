// Builds the cards with live numbers (stats, langs, skyline) from the GitHub GraphQL API.
// Runs daily in .github/workflows/stats.yml; no dependencies (Node 20+).
import { writeFileSync } from 'node:fs';
import { C, Doc, camera, card, extrude, f1, f2, mix, poly } from '../../theme/lib.mjs';

const login = process.env.GH_LOGIN || 'kendalxr';
const token = process.env.GITHUB_TOKEN;
if (!token) { console.error('GITHUB_TOKEN is missing'); process.exit(1); }

const query = `query($login: String!) {
  user(login: $login) {
    followers { totalCount }
    contributionsCollection {
      totalCommitContributions restrictedContributionsCount
      totalPullRequestContributions totalIssueContributions
      contributionCalendar { totalContributions weeks { contributionDays { date contributionCount } } }
    }
    repositories(first: 100, ownerAffiliations: OWNER, isFork: false, privacy: PUBLIC) {
      totalCount
      nodes { stargazerCount languages(first: 10, orderBy: {field: SIZE, direction: DESC}) { edges { size node { name } } } }
    }
  }
}`;

const res = await fetch('https://api.github.com/graphql', {
  method: 'POST',
  headers: { Authorization: `bearer ${token}`, 'Content-Type': 'application/json', 'User-Agent': 'profile-stats' },
  body: JSON.stringify({ query, variables: { login } }),
});
const json = await res.json();
if (!json.data?.user) { console.error(JSON.stringify(json.errors || json)); process.exit(1); }
const u = json.data.user;
const c = u.contributionsCollection;

const fmt = n => n >= 10000 ? (n / 1000).toFixed(1).replace(/\.0$/, '') + 'k' : n.toLocaleString('en-US');
const date = d => new Date(d + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const plural = (n, word) => `${fmt(n)} ${word}${n === 1 ? '' : 's'}`;
const save = (name, doc) => writeFileSync(new URL(`../../assets/${name}.svg`, import.meta.url), String(doc));
// Entrances move but never hide: browsers hold an off-screen image on its first frame.
const RISE = '@keyframes rise{from{transform:translateY(8px)}}';

// ---- stats card ----
{
  const items = [
    ['Commits', c.totalCommitContributions + c.restrictedContributionsCount],
    ['Pull requests', c.totalPullRequestContributions],
    ['Issues', c.totalIssueContributions],
    ['Public repos', u.repositories.totalCount],
    ['Stars', u.repositories.nodes.reduce((a, r) => a + r.stargazerCount, 0)],
    ['Followers', u.followers.totalCount],
  ];
  const doc = new Doc(430, 216, `GitHub stats: ${items.map(([k, v]) => `${k} ${fmt(v)}`).join(', ')}`);
  doc.style(`.in{animation:rise .7s ease-out backwards}${RISE}`);
  doc.add(card(430, 216), doc.text('GitHub in numbers', 24, 36, { font: 'b7', size: 19 }));
  items.forEach(([k, v], i) => {
    const x = 24 + (i % 3) * 134, y = 102 + Math.floor(i / 3) * 78;
    const number = extrude(doc.text(fmt(v), x, y, { font: 'b7', size: 38, fill: 'inherit' }), { depth: 6, dx: .55, dy: .55 });
    doc.add(`<g class="in" style="animation-delay:${f2(.1 + i * .1)}s">${number}${doc.text(k, x, y + 24, { size: 14, fill: C.dim })}</g>`);
  });
  save('stats', doc);
}

// ---- languages card: share of code as solid bars ----
const bytes = new Map();
for (const r of u.repositories.nodes) for (const e of r.languages.edges) bytes.set(e.node.name, (bytes.get(e.node.name) || 0) + e.size);
const sum = [...bytes.values()].reduce((a, b) => a + b, 0) || 1;
const top = [...bytes.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([name, size]) => [name, size / sum]);
{
  const pct = v => (v * 100).toFixed(1) + '%';
  const doc = new Doc(430, 216, `Top languages in public repos: ${top.map(([n, v]) => `${n} ${pct(v)}`).join(', ')}`);
  doc.style(`.in{animation:rise .7s ease-out backwards}${RISE}`);
  doc.add(card(430, 216), doc.text('Top languages', 24, 36, { font: 'b7', size: 19 }), doc.text('public repos', 406, 36, { size: 14, fill: C.dim, anchor: 'end' }));
  const X = 128, W = 208, H = 10, D = 6;
  const bar = (y, w, k) => poly([[X, y], [X + D, y - D], [X + w + D, y - D], [X + w, y]], `fill="${k.top}"`) + poly([[X + w, y], [X + w + D, y - D], [X + w + D, y - D + H], [X + w, y + H]], `fill="${k.side}"`) + poly([[X, y], [X + w, y], [X + w, y + H], [X, y + H]], `fill="${k.front}"`);
  top.forEach(([name, share], i) => {
    const y = 66 + i * 25;
    // Unknown letters in a language name (none so far) fall back to a dash instead of failing the run.
    const safe = [...name].map(ch => /[\x20-\x7e]/.test(ch) ? ch : '-').join('');
    doc.add(doc.text(safe, 24, y + 9, { size: 15, fill: '#e2eef0' }), bar(y, W, { top: '#0c181a', side: '#050a0b', front: '#081113' }),
      `<g class="in" style="animation-delay:${f2(.1 + i * .1)}s">${bar(y, Math.max(2, share / top[0][1] * W), { top: C.top, side: C.side, front: C.front })}</g>`,
      doc.text(pct(share), 406, y + 9, { font: 'm5', size: 13.5, fill: C.ink, anchor: 'end' }));
  });
  save('langs', doc);
}

// ---- skyline: every day of the last year as a tower, with a rover on patrol ----
const weeks = c.contributionCalendar.weeks;
const days = weeks.flatMap(w => w.contributionDays);
const total = c.contributionCalendar.totalContributions;
let longest = 0, run = 0;
for (const d of days) { run = d.contributionCount ? run + 1 : 0; longest = Math.max(longest, run); }
// A day still in progress does not break the streak.
let current = 0;
for (let i = days.length - 1 - (days.at(-1).contributionCount ? 0 : 1); i >= 0 && days[i].contributionCount; i--) current++;
const best = days.reduce((a, d) => d.contributionCount > a.contributionCount ? d : a);
{
  const W = 880, H = 416, N = weeks.length, TALL = 5.6;
  const doc = new Doc(W, H, `Contribution skyline, last 12 months: ${plural(total, 'contribution')}. Current streak ${plural(current, 'day')}, longest ${plural(longest, 'day')}. Best day ${date(best.date)} with ${fmt(best.contributionCount)}.`);
  const cam = camera({ yaw: -18, pitch: 34, scale: 15, ox: 27, oy: 258 }), { P } = cam;
  const height = n => .35 + Math.sqrt(n / Math.max(1, best.contributionCount)) * TALL;
  const tone = t => ({ top: mix('#2a97a1', '#e6fdff', t), front: mix('#0f4a51', '#4fc3cd', t), side: mix('#082a2f', '#1c7780', t) });
  doc.style(`.in{animation:rise .8s ease-out backwards}@keyframes rise{from{transform:translateY(14px)}}`,
    `.beam{animation:beam 2.4s ease-in-out infinite}@keyframes beam{50%{stroke-opacity:.15}}`);
  doc.add(card(W, H), cam.box(-.4, -.4, -.5, N + .7, 10.7, .5, { top: '#04090a', front: '#071213', side: '#050c0d', attrs: ` stroke="${C.cyan}" stroke-opacity=".25" stroke-width=".8"` }));

  const weekday = d => new Date(d.date + 'T00:00:00Z').getUTCDay(), S = .8;
  const tile = (x, y) => `M${[P(x, y), P(x + S, y), P(x + S, y + S), P(x, y + S)].map(q => q.map(f1).join(' ')).join('L')}Z`;
  doc.add(`<path d="${weeks.flatMap((w, x) => w.contributionDays.map(d => tile(x, weekday(d)))).join('')}" fill="#0d1d20"/>`);
  // Painter's order: the last week is the farthest from the camera.
  for (let x = N - 1; x >= 0; x--) {
    const towers = weeks[x].contributionDays.filter(d => d.contributionCount).map(d => cam.box(x, weekday(d), 0, S, S, height(d.contributionCount), tone(Math.sqrt(d.contributionCount / best.contributionCount)))).join('');
    if (towers) doc.add(`<g class="in" style="animation-delay:${f2(x * .022)}s">${towers}</g>`);
  }

  // Beacon over today, tall enough to clear every tower around it, and a label on the best day.
  const last = days.at(-1), roof = (d, x) => P(x + S / 2, weekday(d) + S / 2, d.contributionCount ? height(d.contributionCount) : 0);
  const today = roof(last, N - 1), clear = Math.min(...weeks.slice(-4).flatMap((w, i) => w.contributionDays.map(d => roof(d, N - 4 + i)[1])), today[1]) - 12;
  doc.add(`<path class="beam" d="M${f1(today[0])} ${f1(today[1])}V${f1(clear)}" stroke="${C.ink}" stroke-width="1.5"/>`, doc.text('today', Math.min(today[0], W - 40), clear - 7, { size: 13.5, anchor: 'middle' }));
  const bx = weeks.findIndex(w => w.contributionDays.includes(best)), peak = roof(best, bx);
  const peakLabel = attrs => doc.text(fmt(best.contributionCount), peak[0], peak[1] - 10, { font: 'b7', size: 15, anchor: 'middle', attrs });
  // Black outline first, so the number stays readable over the towers behind it.
  if (best.contributionCount && bx < N - 2) doc.add(peakLabel('stroke="#000" stroke-width="420" stroke-linejoin="round"'), peakLabel(''));

  // Months, painted on the ground in front of the towers.
  let shown = -9;
  weeks.forEach((w, x) => {
    const first = w.contributionDays.find(d => d.date.endsWith('-01'));
    if (!first || x - shown < 3 || x > N - 3) return;
    shown = x;
    doc.add(`<g transform="${cam.floor(x, 9.95, 0, 1 / 15)}">${doc.text(date(first.date).slice(0, 3), 0, 0, { size: 18, fill: C.dim })}</g>`);
  });

  // Rover: boxes in the same world, driving along the near edge.
  const k = .27, part = (x, y, z, w, d, h, colors) => cam.box(x * k, 7.2 + y * k, z * k, w * k, d * k, h * k, colors);
  const dark = { top: '#3b5054', front: '#22343a', side: '#141f22' }, white = { top: '#ffffff', front: '#c3d5d8', side: '#80979b' }, glass = { top: C.top, front: C.deep, side: C.front };
  const wheels = y => [8, 4, 0].map(x => part(x, y, 0, 2.6, 1, 2.6, dark)).join('');
  const rover = wheels(0) + part(8.2, 1.4, 4.6, .8, .8, 4.2, white) + part(7.4, .8, 8.6, 2.6, 2, 1.5, white) + part(9.3, 2.6, 9, .5, .25, .7, glass) + part(.2, 1, 2.2, 10, 4, 2.4, white) + part(-1.6, 2, 3.4, 1.8, 2, 2, dark) + part(1.4, 1.8, 4.6, 4.6, 2.4, .5, glass) + wheels(5);
  const [ax, ay] = P(0, 0), [zx, zy] = P(N - 4, 0), go = t => `translate(${f1((zx - ax) * t)}px,${f1((zy - ay) * t)}px)`;
  doc.style(`.rover{animation:drive 38s linear infinite}@keyframes drive{0%{transform:${go(0)};opacity:0}2%{opacity:1}98%{opacity:1}100%{transform:${go(1)};opacity:0}}`);
  doc.add(`<g class="rover">${rover}</g>`);

  doc.add(extrude(doc.text(fmt(total), 24, 66, { font: 'b7', size: 54, fill: 'inherit' }), { depth: 8, dx: .6, dy: .6 }),
    doc.text('contributions in the last 12 months', 26, 96, { size: 16, fill: '#d5e3e5' }),
    doc.text('Tower height follows a square-root scale', 26, 117, { size: 13, fill: C.dim }));
  [[fmt(current), 'Current streak', 'days'], [fmt(longest), 'Longest streak', 'days'], [fmt(best.contributionCount), 'Best day', date(best.date)]].forEach(([n, label, unit], i) => {
    const x = 532 + i * 114;
    doc.add(doc.text(n, x, 362, { font: 'b7', size: 30 }), doc.text(unit, x + doc.width(n, { font: 'b7', size: 30 }) + 6, 362, { size: 14, fill: C.dim }), doc.text(label, x, 386, { size: 14, fill: C.dim }));
  });
  save('skyline', doc);
}

console.log(`stats: ${total} contributions, ${u.repositories.totalCount} repos; streak ${current}/${longest}; langs: ${top.map(([n]) => n).join(', ')}`);

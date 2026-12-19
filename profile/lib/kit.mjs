// Shared drawing kit: palettes, small helpers, the Card SVG builder, and icons.
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import subsetFont from 'subset-font';
import * as simpleIcons from 'simple-icons';

export const profileDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
export const rootDir = path.dirname(profileDir);
export const cardsDir = path.join(profileDir, 'cards');

const fontRegular = await fs.readFile(path.join(profileDir, 'fonts', 'JetBrainsMono-Regular.ttf'));
const fontBold = await fs.readFile(path.join(profileDir, 'fonts', 'JetBrainsMono-Bold.ttf'));

// ---------------------------------------------------------------------------
// Palette
// ---------------------------------------------------------------------------

const BASE_PALETTES = {
  light: {
    bg: '#F7F7F7',
    border: '#DCDCE0',
    text: '#111113',
    sub: '#5C5C66',
    c: ['#EAEAEF', '#D4D4D8', '#A1A1AA', '#52525B', '#27272A'],
  },
  dark: {
    bg: '#0E0E10',
    border: '#27272A',
    text: '#F5F5F7',
    sub: '#A1A1AA',
    c: ['#18181B', '#27272A', '#52525B', '#A1A1AA', '#FFFFFF'],
  },
};

export function hexToRgb(hex) {
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
export function rgbToHex([r, g, b]) {
  return `#${[r, g, b]
    .map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase()}`;
}
export function mix(a, b, t) {
  const A = hexToRgb(a);
  const B = hexToRgb(b);
  return rgbToHex([A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t]);
}
export function ramp(anchors, count) {
  const segments = anchors.length - 1;
  const out = [];
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const seg = Math.min(segments - 1, Math.floor(t * segments));
    out.push(mix(anchors[seg], anchors[seg + 1], t * segments - seg));
  }
  return out;
}

export function makePalette(mode) {
  const base = BASE_PALETTES[mode];
  const c = base.c;
  // Light mode: bright face pixels get the deeper grays. Dark mode: the shades flip (bright -> light).
  const photoShades =
    mode === 'light'
      ? ramp(['#D4D4D8', '#A1A1AA', '#71717A', '#52525B', '#27272A'], 7)
      : ramp(['#3F3F46', '#52525B', '#A1A1AA', '#D4D4D8', '#FFFFFF'], 7);
  const langTones =
    mode === 'light'
      ? [c[4], c[3], c[2], mix(c[1], c[2], 0.4), c[1]]
      : [c[4], c[3], mix(c[3], c[2], 0.5), c[2], mix(c[2], c[1], 0.5)];
  return {
    ...base,
    mode,
    accent: mode === 'light' ? '#27272A' : '#F5F5F7',
    flash: mode === 'light' ? '#A1A1AA' : '#A1A1AA',
    photoShades,
    langTones,
  };
}

// ---------------------------------------------------------------------------
// Small utilities
// ---------------------------------------------------------------------------

export const f = (n) => String(Math.round(n * 100) / 100);
export const round3 = (n) => Math.round(n * 1000) / 1000;
export const quant = (t, step = 0.02) => Math.round(Math.round(t / step) * step * 1000) / 1000;
export const escXml = (s) =>
  String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
export const hash01 = (str) => crypto.createHash('sha1').update(str).digest().readUInt32BE(0) / 0xffffffff;
export const shortHash = (str) => crypto.createHash('sha1').update(str).digest('hex').slice(0, 7);
export const slugify = (str) =>
  String(str)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 28) || 'item';

export const sq = (x, y, s, fill, { rx = 2, cls = '', style = '', extra = '' } = {}) =>
  `<rect x="${f(x)}" y="${f(y)}" width="${f(s)}" height="${f(s)}" rx="${rx}" fill="${fill}"${
    cls ? ` class="${cls}"` : ''
  }${style ? ` style="${style}"` : ''}${extra ? ` ${extra}` : ''}/>`;

export function wrapText(text, maxChars, maxLines) {
  const words = String(text).trim().split(/\s+/).filter(Boolean);
  const lines = [];
  let current = '';
  for (let word of words) {
    while (word.length > maxChars) {
      if (current) {
        lines.push(current);
        current = '';
      }
      lines.push(word.slice(0, maxChars));
      word = word.slice(maxChars);
    }
    if (!current) current = word;
    else if (current.length + 1 + word.length <= maxChars) current += ` ${word}`;
    else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    let last = kept[maxLines - 1];
    if (last.length > maxChars - 3) last = last.slice(0, maxChars - 3);
    last = last.replace(/\s+\S*$/, '').trimEnd();
    kept[maxLines - 1] = `${last}...`;
    return kept;
  }
  return lines;
}

export function splitRole(role) {
  for (const marker of [' building ', ' shipping ']) {
    const idx = role.indexOf(marker);
    if (idx > 0) return [role.slice(0, idx), role.slice(idx + 1)];
  }
  const lines = wrapText(role, 58, 2);
  return lines.length ? lines : [role];
}

// ---------------------------------------------------------------------------
// Fonts (subset per card, embedded as base64 woff2)
// ---------------------------------------------------------------------------

const fontCache = new Map();
export async function embeddedFonts(text) {
  const chars = [...new Set([...String(text), ' '])].sort().join('');
  if (fontCache.has(chars)) return fontCache.get(chars);
  const [regular, bold] = await Promise.all([
    subsetFont(fontRegular, chars, { targetFormat: 'woff2' }),
    subsetFont(fontBold, chars, { targetFormat: 'woff2' }),
  ]);
  const reg64 = Buffer.from(regular).toString('base64');
  const bold64 = Buffer.from(bold).toString('base64');
  const css =
    `@font-face{font-family:'JBM';font-style:normal;font-weight:400;font-display:block;src:url(data:font/woff2;base64,${reg64}) format('woff2')}` +
    `@font-face{font-family:'JBM';font-style:normal;font-weight:700;font-display:block;src:url(data:font/woff2;base64,${bold64}) format('woff2')}`;
  fontCache.set(chars, css);
  return css;
}

// ---------------------------------------------------------------------------
// Card: one standalone SVG with a baked-in loop timeline (10-14 seconds)
// ---------------------------------------------------------------------------

export class Card {
  constructor({ id, w, h, duration = 12, palette, title, alt, rx = 24 }) {
    this.id = id;
    this.w = w;
    this.h = h;
    this.D = duration;
    this.P = palette;
    this.title = title;
    this.alt = alt;
    this.rx = rx;
    this.body = [];
    this.kfs = new Map();
    this.kfOrder = [];
    this.used = new Set();
    this.counter = 0;
  }

  add(markup) {
    this.body.push(markup);
    return this;
  }

  pct(t) {
    return `${(Math.max(0, Math.min(1, t / this.D)) * 100).toFixed(2)}%`;
  }

  register(key, build) {
    let name = this.kfs.get(key);
    if (!name) {
      name = `k${this.counter++}`;
      this.kfs.set(key, name);
      this.kfOrder.push({ name, css: build() });
    }
    return name;
  }

  text(x, y, str, opts = {}) {
    const { size = 14, weight = 400, fill = this.P.text, anchor = 'start', ls = 0, cls = '', opacity = 1 } = opts;
    this.used.add(String(str));
    const attrs = [
      `x="${f(x)}"`,
      `y="${f(y)}"`,
      `font-size="${f(size)}"`,
      `font-weight="${weight}"`,
      `fill="${fill}"`,
      `text-anchor="${anchor}"`,
    ];
    if (ls) attrs.push(`letter-spacing="${ls}"`);
    if (opacity !== 1) attrs.push(`opacity="${opacity}"`);
    if (cls) attrs.push(`class="${cls}"`);
    return `<text ${attrs.join(' ')}>${escXml(str)}</text>`;
  }

  // Pop in (scale + fade), hold, then clear at the end of the loop.
  kfPop(delay, opts = {}) {
    const { rise = 0.45, from = 0.25, over = 1.12, clearStart = this.D - 0.75, clearDur = 0.4 } = opts;
    const cs = Math.min(clearStart, this.D - 0.18);
    const d = Math.max(0, Math.min(delay, cs - rise));
    const ce = Math.min(this.D - 0.05, cs + clearDur);
    const key = `pop|${round3(d)}|${rise}|${from}|${over}|${round3(cs)}|${round3(ce)}`;
    return this.register(key, () => {
      const first = d <= 0.0001 ? '0%' : `0%,${this.pct(d)}`;
      return [
        `${first}{opacity:0;transform:scale(${from})}`,
        `${this.pct(d + rise * 0.62)}{opacity:1;transform:scale(${over})}`,
        `${this.pct(d + rise)}{opacity:1;transform:scale(1)}`,
        `${this.pct(cs)}{opacity:1;transform:scale(1)}`,
        `${this.pct(ce)}{opacity:0;transform:scale(${from})}`,
        `100%{opacity:0;transform:scale(${from})}`,
      ].join('');
    });
  }

  // Fade and slide in, hold, then clear.
  kfFade(delay, opts = {}) {
    const { rise = 0.4, dy = 8, clearStart = this.D - 0.75, clearDur = 0.35 } = opts;
    const cs = Math.min(clearStart, this.D - 0.2);
    const d = Math.max(0, Math.min(delay, cs - rise));
    const ce = Math.min(this.D - 0.05, cs + clearDur);
    const key = `fade|${round3(d)}|${rise}|${dy}|${round3(cs)}|${round3(ce)}`;
    return this.register(key, () => {
      const first = d <= 0.0001 ? '0%' : `0%,${this.pct(d)}`;
      return [
        `${first}{opacity:0;transform:translateY(${f(dy)}px)}`,
        `${this.pct(d + rise * 0.72)}{opacity:1;transform:translateY(0px)}`,
        `${this.pct(d + rise)}{opacity:1;transform:translateY(0px)}`,
        `${this.pct(cs)}{opacity:1;transform:translateY(0px)}`,
        `${this.pct(ce)}{opacity:0;transform:translateY(${f(-dy * 0.35)}px)}`,
        `100%{opacity:0;transform:translateY(${f(-dy * 0.35)}px)}`,
      ].join('');
    });
  }

  // Drop in from above with a tiny bounce.
  kfDrop(delay, opts = {}) {
    const { rise = 0.42, drop = 56, clearStart = this.D - 0.75, clearDur = 0.4 } = opts;
    const cs = Math.min(clearStart, this.D - 0.18);
    const d = Math.max(0, Math.min(delay, cs - rise));
    const ce = Math.min(this.D - 0.05, cs + clearDur);
    const key = `drop|${round3(d)}|${rise}|${drop}|${round3(cs)}|${round3(ce)}`;
    return this.register(key, () => {
      const first = d <= 0.0001 ? '0%' : `0%,${this.pct(d)}`;
      return [
        `${first}{opacity:0;transform:translateY(${f(-drop)}px)}`,
        `${this.pct(d + rise * 0.72)}{opacity:1;transform:translateY(3px)}`,
        `${this.pct(d + rise)}{opacity:1;transform:translateY(0px)}`,
        `${this.pct(cs)}{opacity:1;transform:translateY(0px)}`,
        `${this.pct(ce)}{opacity:0;transform:translateY(${f(-drop * 0.3)}px)}`,
        `100%{opacity:0;transform:translateY(${f(-drop * 0.3)}px)}`,
      ].join('');
    });
  }

  // Flip in around the Y axis.
  kfFlip(delay, opts = {}) {
    const { rise = 0.55, clearStart = this.D - 0.75, clearDur = 0.35 } = opts;
    const cs = Math.min(clearStart, this.D - 0.18);
    const d = Math.max(0, Math.min(delay, cs - rise));
    const ce = Math.min(this.D - 0.05, cs + clearDur);
    const key = `flip|${round3(d)}|${rise}|${round3(cs)}|${round3(ce)}`;
    return this.register(key, () => {
      const first = d <= 0.0001 ? '0%' : `0%,${this.pct(d)}`;
      return [
        `${first}{opacity:0;transform:perspective(500px) rotateY(-90deg)}`,
        `${this.pct(d + rise * 0.58)}{opacity:1;transform:perspective(500px) rotateY(12deg)}`,
        `${this.pct(d + rise)}{opacity:1;transform:perspective(500px) rotateY(0deg)}`,
        `${this.pct(cs)}{opacity:1;transform:perspective(500px) rotateY(0deg)}`,
        `${this.pct(ce)}{opacity:0;transform:perspective(500px) rotateY(78deg)}`,
        `100%{opacity:0;transform:perspective(500px) rotateY(78deg)}`,
      ].join('');
    });
  }

  // Stroke dash draw-on.
  kfDash(delay, { draw = 1.9, length, clearStart = this.D - 0.65, clearDur = 0.25 }) {
    const cs = Math.min(clearStart, this.D - 0.25);
    const d = Math.max(0, Math.min(delay, cs - draw));
    const ce = Math.min(this.D - 0.05, cs + clearDur);
    const key = `dash|${round3(d)}|${draw}|${f(length)}|${round3(cs)}|${round3(ce)}`;
    return this.register(key, () => {
      const first = d <= 0.0001 ? '0%' : `0%,${this.pct(d)}`;
      return [
        `${first}{stroke-dashoffset:${f(length)}}`,
        `${this.pct(d + draw)}{stroke-dashoffset:0}`,
        `${this.pct(cs)}{stroke-dashoffset:0}`,
        `${this.pct(ce)}{stroke-dashoffset:${f(length)}}`,
        `100%{stroke-dashoffset:${f(length)}}`,
      ].join('');
    });
  }

  // Header name grid: background cells start as a random contribution graph, then clear.
  kfNameBg(clearDelay) {
    const cs = this.D - 0.7;
    const ce = this.D - 0.15;
    const key = `namebg|${round3(clearDelay)}|${round3(cs)}|${round3(ce)}`;
    return this.register(key, () =>
      [
        `0%,${this.pct(clearDelay)}{fill:var(--r)}`,
        `${this.pct(clearDelay + 0.35)}{fill:${this.P.c[0]}}`,
        `${this.pct(cs)}{fill:${this.P.c[0]}}`,
        `${this.pct(ce)}{fill:var(--r)}`,
        `100%{fill:var(--r)}`,
      ].join('')
    );
  }

  // Header name grid: a letter cell lights up left-to-right, then a soft light sweeps it.
  kfNameCell(lit, sweep) {
    const P = this.P;
    const cs = this.D - 0.7;
    const ce = this.D - 0.15;
    const sw = Math.max(sweep, lit + 0.45);
    const key = `namecell|${round3(lit)}|${round3(sw)}|${round3(cs)}|${round3(ce)}`;
    return this.register(key, () =>
      [
        `0%,${this.pct(lit)}{fill:var(--r);transform:scale(1)}`,
        `${this.pct(lit + 0.12)}{fill:${P.accent};transform:scale(1.28)}`,
        `${this.pct(lit + 0.36)}{fill:${P.accent};transform:scale(1)}`,
        `${this.pct(sw)}{fill:${P.accent};transform:scale(1)}`,
        `${this.pct(sw + 0.1)}{fill:${P.flash};transform:scale(1.14)}`,
        `${this.pct(sw + 0.4)}{fill:${P.accent};transform:scale(1)}`,
        `${this.pct(cs)}{fill:${P.accent};transform:scale(1)}`,
        `${this.pct(ce)}{fill:var(--r);transform:scale(1)}`,
        `100%{fill:var(--r);transform:scale(1)}`,
      ].join('')
    );
  }

  async render() {
    const fonts = await embeddedFonts([...this.used].join(''));
    const css = [
      `text{font-family:'JBM','JetBrains Mono',ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}`,
      `.an{animation-duration:${this.D}s;animation-timing-function:ease-out;animation-iteration-count:infinite;animation-fill-mode:both;transform-box:fill-box;transform-origin:center}`,
      `@media (prefers-reduced-motion: reduce){.an{animation:none !important}}`,
      ...this.kfOrder.map(({ name, css: body }) => `.${name}{animation-name:${name}}@keyframes ${name}{${body}}`),
    ].join('\n');
    const titleId = `title-${this.id}`;
    return [
      '<?xml version="1.0" encoding="UTF-8"?>',
      `<svg xmlns="http://www.w3.org/2000/svg" width="${this.w}" height="${this.h}" viewBox="0 0 ${this.w} ${this.h}" role="img" aria-labelledby="${titleId}">`,
      `<title id="${titleId}">${escXml(this.title)}</title>`,
      `<style><![CDATA[${fonts}\n${css}]]></style>`,
      `<rect x="1" y="1" width="${this.w - 2}" height="${this.h - 2}" rx="${this.rx - 1}" fill="${this.P.bg}" stroke="${this.P.border}" stroke-width="2"/>`,
      ...this.body,
      '</svg>',
      '',
    ].join('\n');
  }
}

// ---------------------------------------------------------------------------
// Icons (simple-icons when available; hand-drawn line icons otherwise)
// ---------------------------------------------------------------------------

export const STACK_ICONS = {
  'Next.js': 'nextdotjs',
  TypeScript: 'typescript',
  JavaScript: 'javascript',
  'Node.js': 'nodedotjs',
  Git: 'git',
  GitHub: 'github',
  Resend: 'resend',
  Vercel: 'vercel',
};

function simpleIcon(slug) {
  if (!slug) return null;
  const key = `si${slug[0].toUpperCase()}${slug.slice(1)}`;
  const icon = simpleIcons[key];
  return icon ? { path: icon.path } : null;
}

const LINE_ICONS = {
  linkedin: (c) =>
    `<g fill="none" stroke="${c}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="5.6" cy="6" r="1.4" fill="${c}" stroke="none"/><path d="M5.6 10v8.5"/><path d="M11 18.5V10m0 3.4c.5-2.3 2.4-3.9 4.8-3.9 2.8 0 4.5 1.8 4.5 5v4"/></g>`,
  generic: (c) =>
    `<g fill="none" stroke="${c}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="3.5" width="17" height="17" rx="4"/><path d="M9 9l-3 3 3 3M15 9l3 3-3 3M13.2 7.5l-2.4 9"/></g>`,
};

// kind: a simple-icons slug, 'line-linkedin' or 'line-generic'
export function iconMarkup(kind, x, y, size, color) {
  let inner;
  if (kind === 'line-linkedin') inner = LINE_ICONS.linkedin(color);
  else if (kind === 'line-generic') inner = LINE_ICONS.generic(color);
  else {
    const icon = simpleIcon(kind);
    inner = icon ? `<path d="${icon.path}" fill="${color}"/>` : LINE_ICONS.generic(color);
  }
  return `<svg x="${f(x)}" y="${f(y)}" width="${f(size)}" height="${f(size)}" viewBox="0 0 24 24" aria-hidden="true">${inner}</svg>`;
}

export function linkIconKind(icon) {
  const map = { instagram: 'instagram', github: 'github', gmail: 'gmail', email: 'gmail' };
  if (icon === 'linkedin') return 'line-linkedin';
  return map[icon] || icon || 'line-generic';
}

// Shown on numeric cards until profile/fetch.mjs has been run with GITHUB_TOKEN.
export function awaitingPanel(card, P, { x, y, w, h, delay = 0.35, title, note, size = 20 }) {
  const heading = title || 'Awaiting GitHub token / sync';
  const detail = note || 'Run profile/fetch.mjs with GITHUB_TOKEN';
  card.used.add(heading);
  card.used.add(detail);
  const kf = card.kfFade(delay, { rise: 0.45, dy: 10 });
  return (
    `<g class="an ${kf}">` +
    `<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" rx="16" fill="none" stroke="${P.border}" stroke-width="2" stroke-dasharray="7 7"/>` +
    card.text(x + w / 2, y + h / 2 - 3, heading, { size, weight: 700, anchor: 'middle' }) +
    card.text(x + w / 2, y + h / 2 + 24, detail, { size: 13, fill: P.sub, anchor: 'middle' }) +
    `</g>`
  );
}

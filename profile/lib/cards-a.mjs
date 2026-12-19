// Cards 1-5: Header, About, Stack, Stats, Languages.
import {
  Card,
  sq,
  f,
  quant,
  hash01,
  shortHash,
  splitRole,
  STACK_ICONS,
  iconMarkup,
  awaitingPanel,
} from './kit.mjs';
import { languageCategories } from './data.mjs';

const GLYPHS = {
  J: ['..###', '....#', '....#', '....#', '....#', '#...#', '.###.'],
  E: ['#####', '#....', '#....', '####.', '#....', '#....', '#####'],
  T: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '..#..'],
  A: ['.###.', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  N: ['#...#', '##..#', '#.#.#', '#..##', '#...#', '#...#', '#...#'],
};

// ---------------------------------------------------------------------------
// 1. Header (1280x420)
// ---------------------------------------------------------------------------

export async function drawHeader(P, photo, cfg, mode = 'dark') {
  const W = 1280;
  const H = 420;
  const D = 12;
  const alt = `${cfg.name} - ${cfg.role}. Based in ${cfg.location}.`;
  const card = new Card({ id: 'header', w: W, h: H, duration: D, palette: P, title: alt, alt });

  // Photo: base grid of empty squares, then the face squares pop in as a ripple.
  const gx = 36;
  const gy = 30;
  const gs = 8;
  const gstep = 9;

  // Light mode mounts the 40x40 portrait on a recessed dark tile so contrast stays crisp.
  if (mode === 'light') {
    card.add(
      `<rect x="${gx - 6}" y="${gy - 6}" width="${40 * gstep + 10}" height="${40 * gstep + 10}" rx="8" fill="#111113" stroke="#27272A" stroke-width="1.5"/>`
    );
  }

  const baseBg = mode === 'light' ? '#18181B' : P.c[0];
  const shades = mode === 'light'
    ? ['#27272A', '#3F3F46', '#52525B', '#71717A', '#A1A1AA', '#D4D4D8', '#FFFFFF']
    : P.photoShades;

  for (let r = 0; r < 40; r++) {
    for (let c = 0; c < 40; c++) {
      card.add(sq(gx + c * gstep, gy + r * gstep, gs, baseBg, { rx: 2.2 }));
    }
  }
  for (let r = 0; r < 40; r++) {
    for (let c = 0; c < 40; c++) {
      const level = photo[r * 40 + c];
      if (!level) continue;
      const jitter = hash01(`photo-${c}-${r}`) * 0.16;
      const delay = quant(0.1 + c * 0.024 + r * 0.014 + jitter, 0.04);
      const kf = card.kfPop(delay, { rise: 0.5, from: 0.2, over: 1.14 });
      card.add(sq(gx + c * gstep, gy + r * gstep, gs, shades[level - 1], { rx: 2.2, cls: `an ${kf}` }));
    }
  }

  // Name in a 5x7 pixel font, sitting inside a 31x11 contribution grid.
  const nameCols = 31;
  const nameRows = 11;
  const cell = 16;
  const gap = 3;
  const nstep = cell + gap;
  const nx = 452;
  const ny = 58;
  const startCol = 4;
  const startRow = 2;
  const nameLetters = String(cfg.name).toUpperCase().split('');
  const letterCells = new Set();
  nameLetters.forEach((ch, li) => {
    const glyph = GLYPHS[ch];
    if (!glyph) return;
    glyph.forEach((rowStr, ry) => {
      [...rowStr].forEach((value, rx) => {
        if (value === '#') letterCells.add(`${startCol + li * 6 + rx},${startRow + ry}`);
      });
    });
  });

  const randomShade = [0, 1, 1, 2, 2, 2, 3, 3, 4, 4];
  for (let r = 0; r < nameRows; r++) {
    for (let c = 0; c < nameCols; c++) {
      const x = nx + c * nstep;
      const y = ny + r * nstep;
      const randIdx = randomShade[Math.floor(hash01(`name-rand-${c}-${r}`) * randomShade.length)];
      const randColor = P.c[randIdx];
      if (letterCells.has(`${c},${r}`)) {
        const lit = quant(1.3 + c * 0.05 + r * 0.012, 0.02);
        const sweep = quant(2.95 + c * 0.035 + r * 0.022, 0.02);
        const kf = card.kfNameCell(lit, sweep);
        card.add(sq(x, y, cell, P.accent, { rx: 4, cls: `an ${kf}`, style: `--r:${randColor}` }));
      } else {
        const clearDelay = quant(0.85 + c * 0.022 + r * 0.016 + hash01(`name-clr-${c}-${r}`) * 0.1, 0.04);
        const kf = card.kfNameBg(clearDelay);
        card.add(sq(x, y, cell, P.c[0], { rx: 4, cls: `an ${kf}`, style: `--r:${randColor}` }));
      }
    }
  }

  // Role and location underneath.
  const roleLines = splitRole(cfg.role);
  const kfRole1 = card.kfFade(2.5, { rise: 0.45, dy: 10 });
  card.add(card.text(nx, 322, roleLines[0], { size: 22, weight: 700, cls: `an ${kfRole1}` }));
  if (roleLines[1]) {
    const kfRole2 = card.kfFade(2.64, { rise: 0.45, dy: 10 });
    card.add(card.text(nx, 352, roleLines[1], { size: 20, weight: 400, fill: P.sub, cls: `an ${kfRole2}` }));
  }
  const kfLoc = card.kfFade(2.82, { rise: 0.4, dy: 8 });
  card.add(
    `<g class="an ${kfLoc}">` +
      sq(nx, 376, 10, P.accent, { rx: 2 }) +
      card.text(nx + 20, 386, cfg.location, { size: 15, fill: P.sub }) +
      `</g>`
  );

  return { svg: await card.render(), alt };
}

// ---------------------------------------------------------------------------
// 2. About (git log --graph panel)
// ---------------------------------------------------------------------------

export async function drawAbout(P, cfg) {
  const items = (cfg.about ?? []).filter(Boolean);
  const W = 1280;
  const spacing = 52;
  const firstY = 102;
  const H = firstY + Math.max(0, items.length - 1) * spacing + 60;
  const D = 12;
  const alt = `About ${cfg.name} as a git log, newest first: ${items.map((it) => it.text).join('; ')}.`;
  const card = new Card({ id: 'about', w: W, h: H, duration: D, palette: P, title: alt, alt });

  const prompt = `$ git log --graph --oneline --decorate -${items.length}`;
  card.add(card.text(60, 48, '$', { size: 14, weight: 700, fill: P.accent }));
  card.add(card.text(78, 48, prompt.slice(2), { size: 14, fill: P.sub }));

  const firstDotY = firstY - 6;
  const lastDotY = firstY + Math.max(0, items.length - 1) * spacing - 6;
  const lineLength = Math.max(1, lastDotY - firstDotY);
  if (items.length > 0) {
    const kfLine = card.kfDash(0.3, { draw: 1.9, length: lineLength });
    card.add(
      `<line x1="64" y1="${firstDotY}" x2="64" y2="${lastDotY}" stroke="${P.sub}" stroke-opacity="0.55" stroke-width="2" stroke-linecap="round" stroke-dasharray="${lineLength}" stroke-dashoffset="0" class="an ${kfLine}"/>`
    );
  }

  items.forEach((item, i) => {
    const y = firstY + i * spacing;
    const msg = String(item.text);
    const hash = shortHash(msg);
    const delay = quant(0.36 + i * 0.36, 0.02);
    const kfRow = card.kfFade(delay, { rise: 0.45, dy: 8 });
    const hashX = 96;
    const msgX = hashX + 7 * 10.2 + 17;
    const parts = [
      sq(58, y - 12, 12, P.accent, { rx: 3 }),
      card.text(hashX, y, hash, { size: 17, weight: 700, fill: P.accent }),
      card.text(msgX, y, msg, { size: 17, fill: P.text }),
    ];
    if (i === 0) {
      parts.push(
        card.text(msgX + msg.length * 10.2 + 12, y, '(HEAD -> main)', { size: 15, weight: 700, fill: P.accent })
      );
    }
    if (item.when) {
      parts.push(card.text(1240, y, String(item.when), { size: 14, fill: P.sub, anchor: 'end' }));
    }
    card.add(`<g class="an ${kfRow}">${parts.join('')}</g>`);
  });

  return { svg: await card.render(), alt };
}

// ---------------------------------------------------------------------------
// 3. Stack (8 square tiles per row, flipping in one by one)
// ---------------------------------------------------------------------------

export async function drawStack(P, cfg) {
  const W = 1280;
  const H = 252;
  const D = 12;
  const items = cfg.stack ?? [];
  const alt = `Stack: ${items.join(', ')}.`;
  const card = new Card({ id: 'stack', w: W, h: H, duration: D, palette: P, title: alt, alt });

  card.add(card.text(36, 50, 'Stack', { size: 22, weight: 700 }));
  card.add(card.text(1244, 50, 'tools I build with', { size: 14, fill: P.sub, anchor: 'end' }));

  const tile = 138;
  const gap = 16;
  const startX = 32;
  const startY = 78;
  items.forEach((rawName, i) => {
    const name = String(rawName);
    const col = i % 8;
    const row = Math.floor(i / 8);
    const x = startX + col * (tile + gap);
    const y = startY + row * (tile + gap);
    const delay = quant(0.35 + i * 0.085, 0.02);
    const kf = card.kfFlip(delay, { rise: 0.55 });

    let iconKind = 'line-generic';
    if (Object.prototype.hasOwnProperty.call(STACK_ICONS, name)) {
      iconKind = STACK_ICONS[name] === null ? 'line-sql' : STACK_ICONS[name];
    }
    const parts = [
      sq(x, y, tile, P.c[0], { rx: 14 }),
      iconMarkup(iconKind, x + 48, y + 22, 42, P.accent),
    ];
    const words = name.split(' ');
    if (words.length > 1) {
      parts.push(card.text(x + tile / 2, y + 88, words[0], { size: 13, weight: 700, anchor: 'middle' }));
      parts.push(card.text(x + tile / 2, y + 105, words.slice(1).join(' '), { size: 13, weight: 700, anchor: 'middle' }));
    } else {
      parts.push(card.text(x + tile / 2, y + 99, name, { size: 13, weight: 700, anchor: 'middle' }));
    }
    card.add(`<g class="an ${kf}">${parts.join('')}</g>`);
  });

  return { svg: await card.render(), alt };
}

// ---------------------------------------------------------------------------
// 4. Stats (630x384): five towers of stacked blocks on a log scale
// ---------------------------------------------------------------------------

export async function drawStats(P, data) {
  const W = 630;
  const H = 384;
  const D = 12;
  const card = new Card({ id: 'stats', w: W, h: H, duration: D, palette: P });

  card.add(card.text(32, 46, 'GitHub stats', { size: 20, weight: 700 }));

  if (!data) {
    const alt = 'GitHub stats are awaiting GitHub token / sync. Run profile/fetch.mjs with GITHUB_TOKEN.';
    card.title = alt;
    card.alt = alt;
    card.add(awaitingPanel(card, P, { x: 32, y: 86, w: 566, h: 248 }));
    return { svg: await card.render(), alt };
  }

  const metrics = [
    ['commits', data.stats.commits],
    ['PRs', data.stats.prs],
    ['issues', data.stats.issues],
    ['stars', data.stats.stars],
    ['repos', data.stats.repos],
  ];
  const alt = `GitHub stats: ${metrics.map(([label, value]) => `${value} ${label}`).join(', ')}.`;
  card.title = alt;
  card.alt = alt;

  card.add(
    `<line x1="32" y1="326.5" x2="598" y2="326.5" stroke="${P.border}" stroke-width="2" stroke-linecap="round"/>`
  );

  const block = 22;
  const step = block + 4;
  const baseline = 326;
  const maxBlocks = 9;
  const blocksFor = (n) => (n > 0 ? Math.min(maxBlocks, Math.max(1, Math.round(Math.log10(n + 1) * 3.6))) : 0);

  metrics.forEach(([label, value], i) => {
    const cx = 32 + (566 / 5) * (i + 0.5);
    const count = blocksFor(value);
    for (let level = 0; level < count; level++) {
      const delay = quant(0.5 + i * 0.12 + level * 0.07, 0.02);
      const kf = card.kfDrop(delay, { rise: 0.42, drop: 56 });
      card.add(sq(cx - block / 2, baseline - block - level * step, block, P.accent, { rx: 5, cls: `an ${kf}` }));
    }
    const topY = count > 0 ? baseline - block - (count - 1) * step : baseline;
    const numberY = count > 0 ? topY - 14 : baseline - 12;
    const numDelay = quant(0.5 + i * 0.12 + count * 0.07 + 0.28, 0.02);
    const kfNum = card.kfPop(numDelay, { rise: 0.32, from: 0.6, over: 1.12 });
    card.add(
      card.text(cx, numberY, value.toLocaleString('en-US'), {
        size: 21,
        weight: 700,
        anchor: 'middle',
        cls: `an ${kfNum}`,
      })
    );
    card.add(card.text(cx, 350, label, { size: 13, fill: P.sub, anchor: 'middle' }));
  });

  return { svg: await card.render(), alt };
}

// ---------------------------------------------------------------------------
// 5. Languages (630x384): 10x10 grid, each square is 1%, filling square by square
// ---------------------------------------------------------------------------

export async function drawLanguages(P, data) {
  const W = 630;
  const H = 384;
  const D = 12;
  const categories = data ? languageCategories(data.languages ?? []) : [];
  const awaiting = categories.length === 0;
  const alt = awaiting
    ? 'Languages are awaiting GitHub token / sync. Run profile/fetch.mjs with GITHUB_TOKEN.'
    : `Languages: ${categories.map((c) => `${c.name} ${c.pct}%`).join(', ')}.`;
  const card = new Card({ id: 'languages', w: W, h: H, duration: D, palette: P, title: alt, alt });

  card.add(card.text(32, 46, 'Languages', { size: 20, weight: 700 }));

  const x0 = 32;
  const y0 = 92;
  const cell = 24;
  const gap = 4;
  const step = cell + gap;
  const rx = 5;
  for (let i = 0; i < 100; i++) {
    const c = i % 10;
    const r = Math.floor(i / 10);
    card.add(sq(x0 + c * step, y0 + r * step, cell, P.c[0], { rx }));
  }

  if (awaiting) {
    const kf = card.kfFade(0.45, { rise: 0.45, dy: 10 });
    const parts = [
      card.text(344, 142, 'Awaiting', { size: 20, weight: 700 }),
      card.text(344, 168, 'GitHub token / sync', { size: 20, weight: 700 }),
      card.text(344, 202, 'Run profile/fetch.mjs', { size: 12, fill: P.sub }),
      card.text(344, 220, 'with GITHUB_TOKEN', { size: 12, fill: P.sub }),
    ];
    card.add(`<g class="an ${kf}">${parts.join('')}</g>`);
    return { svg: await card.render(), alt };
  }

  const order = [];
  categories.forEach((cat, ci) => {
    for (let k = 0; k < cat.pct; k++) order.push(ci);
  });
  while (order.length < 100) order.push(Math.max(0, categories.length - 1));
  order.slice(0, 100).forEach((ci, i) => {
    const c = i % 10;
    const r = Math.floor(i / 10);
    const delay = quant(0.45 + i * 0.02, 0.02);
    const kf = card.kfPop(delay, { rise: 0.28, from: 0.2, over: 1.16 });
    card.add(
      sq(x0 + c * step, y0 + r * step, cell, P.langTones[ci % P.langTones.length], { rx, cls: `an ${kf}` })
    );
  });

  const lx = 344;
  const rightX = 598;
  const startY = 116;
  const rowH = 44;
  categories.forEach((entry, j) => {
    const y = startY + j * rowH;
    const kf = card.kfFade(quant(0.75 + j * 0.12, 0.02), { rise: 0.36, dy: 8 });
    const name = entry.name.length > 18 ? `${entry.name.slice(0, 16)}...` : entry.name;
    card.add(
      `<g class="an ${kf}">` +
        sq(lx, y - 12, 12, P.langTones[j % P.langTones.length], { rx: 3 }) +
        card.text(lx + 22, y, name, { size: 13.5, fill: P.text }) +
        card.text(rightX, y, `${entry.pct}%`, { size: 13.5, weight: 700, anchor: 'end', fill: P.text }) +
        `</g>`
    );
  });

  return { svg: await card.render(), alt };
}
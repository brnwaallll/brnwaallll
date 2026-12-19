// Cards 6-9: Streak, Projects, Links and Footer.
import {
  Card,
  sq,
  f,
  quant,
  linkIconKind,
  iconMarkup,
  awaitingPanel,
  wrapText,
} from './kit.mjs';
import { MONTHS, streakStats, fmtRange } from './data.mjs';

// ---------------------------------------------------------------------------
// 6. Streak (1280x244): full-year graph, longest streak lights up day by day
// ---------------------------------------------------------------------------

export async function drawStreak(P, data) {
  const W = 1280;
  const H = 244;
  const D = 13;
  const card = new Card({ id: 'streak', w: W, h: H, duration: D, palette: P });
  card.add(card.text(36, 44, 'Contribution streak', { size: 20, weight: 700 }));

  if (!data) {
    const alt = 'Contribution calendar is awaiting GitHub token / sync. Run profile/fetch.mjs with GITHUB_TOKEN.';
    card.title = alt;
    card.alt = alt;
    card.add(awaitingPanel(card, P, { x: 36, y: 76, w: 1208, h: 132 }));
    return { svg: await card.render(), alt };
  }

  const days = data.days;
  const stats = streakStats(days);
  const streak = stats.longest;
  const current = stats.current;
  const alt =
    `Contribution calendar: ${stats.total} contributions in the last year. ` +
    `Current streak: ${current.len} days. Longest streak: ${streak.len} days.`;
  card.title = alt;
  card.alt = alt;

  const x0 = 36;
  const y0 = 94;
  const cell = 13;
  const step = 16;
  const rx = 3.5;
  const cols = Math.ceil(days.length / 7);

  // Month labels above the grid.
  let prevMonth = -1;
  for (let c = 0; c < cols; c++) {
    const day = days[c * 7];
    if (!day) break;
    const month = Number(day.date.slice(5, 7));
    if (month !== prevMonth) {
      card.add(card.text(x0 + c * step, 84, MONTHS[month - 1], { size: 11, fill: P.sub }));
      prevMonth = month;
    }
  }

  const maxCount = Math.max(1, ...days.map((d) => d.count));
  const levelOf = (count) => {
    if (!count) return 0;
    const ratio = count / maxCount;
    if (ratio <= 0.2) return 1;
    if (ratio <= 0.45) return 2;
    if (ratio <= 0.7) return 3;
    return 4;
  };

  days.forEach((day, i) => {
    const col = Math.floor(i / 7);
    const row = i % 7;
    const delay = quant(0.25 + col * 0.022 + row * 0.012, 0.02);
    const kf = card.kfPop(delay, { rise: 0.35, from: 0.25, over: 1.12, clearStart: D - 0.85, clearDur: 0.38 });
    card.add(
      sq(x0 + col * step, y0 + row * step, cell, P.c[levelOf(day.count)], { rx, cls: `an ${kf}` })
    );
  });

  // Longest streak squares light up one day at a time.
  if (streak.len > 0) {
    for (let idx = streak.start; idx <= streak.end; idx++) {
      const k = idx - streak.start;
      const col = Math.floor(idx / 7);
      const row = idx % 7;
      const delay = quant(2.2 + k * 0.085, 0.02);
      const kf = card.kfPop(delay, {
        rise: 0.28,
        from: 0.2,
        over: 1.36,
        clearStart: D - 0.85,
        clearDur: 0.38,
      });
      card.add(sq(x0 + col * step, y0 + row * step, cell, P.accent, { rx, cls: `an ${kf}` }));
    }
  }

  // Totals beside the graph.
  const blocks = [
    {
      x: 900,
      label: 'CONTRIBUTIONS',
      num: stats.total.toLocaleString('en-US'),
      suffix: '',
      note: 'in the last year',
    },
    {
      x: 1016,
      label: 'CURRENT STREAK',
      num: String(current.len),
      suffix: ' days',
      note: current.len > 0 ? fmtRange(days, current.start, current.end) : 'no active streak',
    },
    {
      x: 1132,
      label: 'LONGEST STREAK',
      num: String(streak.len),
      suffix: ' days',
      note: streak.len > 0 ? fmtRange(days, streak.start, streak.end) : 'no streak yet',
    },
  ];
  blocks.forEach((block, j) => {
    const kf = card.kfFade(quant(0.65 + j * 0.14, 0.02), { rise: 0.4, dy: 8 });
    const parts = [
      card.text(block.x, 114, block.label, { size: 11, weight: 700, fill: P.sub, ls: 0.7 }),
      card.text(block.x, 156, block.num, { size: 32, weight: 700, fill: P.text }),
    ];
    if (block.suffix) {
      parts.push(
        card.text(block.x + block.num.length * 19.2 + 5, 156, block.suffix, { size: 12, fill: P.sub })
      );
    }
    parts.push(card.text(block.x, 180, block.note, { size: 11, fill: P.sub }));
    card.add(`<g class="an ${kf}">${parts.join('')}</g>`);
  });

  return { svg: await card.render(), alt };
}

// ---------------------------------------------------------------------------
// 7a. Projects heading card (1280x108)
// ---------------------------------------------------------------------------

export async function drawProjectsHeading(P, cfg) {
  const W = 1280;
  const H = 108;
  const D = 12;
  const alt = `Projects - selected builds from @${cfg.username}`;
  const card = new Card({ id: 'projects-heading', w: W, h: H, duration: D, palette: P, title: alt, alt });

  const kfTitle = card.kfFade(0.15, { rise: 0.4, dy: 10 });
  const kfSub = card.kfFade(0.28, { rise: 0.4, dy: 8 });
  card.add(card.text(36, 66, 'Projects', { size: 30, weight: 700, cls: `an ${kfTitle}` }));
  card.add(
    card.text(1244, 64, `selected builds from @${cfg.username}`, {
      size: 14,
      fill: P.sub,
      anchor: 'end',
      cls: `an ${kfSub}`,
    })
  );

  return { svg: await card.render(), alt };
}

// ---------------------------------------------------------------------------
// 7b. Project cards (630x240)
// ---------------------------------------------------------------------------

export async function drawProject(P, project, idx) {
  const W = 630;
  const H = 240;
  const D = 12;
  const alt = `${project.name} - ${project.description}. Language: ${project.language}.${
    project.tags?.length ? ` Tags: ${project.tags.join(', ')}.` : ''
  }`;
  const card = new Card({ id: `project-${idx + 1}`, w: W, h: H, duration: D, palette: P, title: alt, alt });

  const kfHead = card.kfFade(0.2, { rise: 0.4, dy: 10 });
  const displayName = project.name.length > 28 ? `${project.name.slice(0, 26)}...` : project.name;
  card.add(
    `<g class="an ${kfHead}">` +
      sq(32, 52, 9, P.accent, { rx: 2 }) +
      card.text(50, 64, displayName, { size: 22, weight: 700 }) +
      `</g>`
  );

  const description = project.description || 'No description provided.';
  const lines = wrapText(description, 66, 3);
  lines.forEach((line, i) => {
    const kf = card.kfFade(quant(0.32 + i * 0.09, 0.02), { rise: 0.38, dy: 8 });
    card.add(card.text(32, 100 + i * 22, line, { size: 14, fill: P.sub, cls: `an ${kf}` }));
  });

  const tagY = 168;
  const tagH = 26;
  let tx = 32;
  const tags = (project.tags || []).map((t) => String(t).toLowerCase()).filter(Boolean);
  tags.forEach((tag, ti) => {
    const label = tag.length > 16 ? `${tag.slice(0, 14)}..` : tag;
    const width = Math.round(20 + label.length * 7.2);
    if (tx + width > 598) return;
    const kf = card.kfFade(quant(0.55 + ti * 0.07, 0.02), { rise: 0.34, dy: 6 });
    card.add(
      `<g class="an ${kf}">` +
        `<rect x="${tx}" y="${tagY}" width="${width}" height="${tagH}" rx="7" fill="${P.c[0]}"/>` +
        card.text(tx + 10, tagY + 18, label, { size: 12, fill: P.text }) +
        `</g>`
    );
    tx += width + 8;
  });

  const kfLang = card.kfFade(0.7, { rise: 0.36, dy: 6 });
  card.add(
    `<g class="an ${kfLang}">` +
      sq(32, 210, 10, P.accent, { rx: 2 }) +
      card.text(50, 220, project.language || 'Code', { size: 13, fill: P.sub }) +
      `</g>`
  );

  return { svg: await card.render(), alt };
}

// ---------------------------------------------------------------------------
// 8. Link buttons (320x88)
// ---------------------------------------------------------------------------

export async function drawLink(P, link) {
  const W = 320;
  const H = 88;
  const D = 12;
  const alt = link.label;
  const card = new Card({ id: `link-${link.label.toLowerCase()}`, w: W, h: H, duration: D, palette: P, title: alt, alt, rx: 20 });

  const kfIcon = card.kfPop(0.18, { rise: 0.42, from: 0.5, over: 1.1 });
  const kind = linkIconKind(link.icon);
  card.add(
    `<g class="an ${kfIcon}">` +
      `<rect x="20" y="22" width="44" height="44" rx="11" fill="${P.c[0]}"/>` +
      iconMarkup(kind, 30, 32, 24, P.accent) +
      `</g>`
  );

  const kfLabel = card.kfFade(0.26, { rise: 0.38, dy: 8 });
  const label = String(link.label);
  const shown = label.length > 16 ? `${label.slice(0, 14)}..` : label;
  card.add(card.text(78, 51, shown, { size: 19, weight: 700, cls: `an ${kfLabel}` }));

  return { svg: await card.render(), alt };
}

// ---------------------------------------------------------------------------
// 9. Footer (1280x120): git push origin main, bar fills, Everything up-to-date
// ---------------------------------------------------------------------------

export async function drawFooter(P, cfg) {
  const W = 1280;
  const H = 120;
  const D = 12;
  const command = String(cfg.footer?.command || 'git push origin main');
  const done = String(cfg.footer?.done || 'Everything up-to-date');
  const alt = `$ ${command} - bar of squares filling up - ${done}`;
  const card = new Card({ id: 'footer', w: W, h: H, duration: D, palette: P, title: alt, alt });

  card.add(card.text(48, 48, '$', { size: 22, weight: 700, fill: P.accent }));
  card.add(card.text(48 + 2 * 13.2, 48, command, { size: 22, weight: 700, fill: P.text }));

  const barCount = 28;
  const size = 18;
  const gap = 5;
  const step = size + gap;
  const barX = 48;
  const barY = 66;
  for (let i = 0; i < barCount; i++) {
    const delay = quant(0.45 + i * 0.085, 0.02);
    const kf = card.kfPop(delay, { rise: 0.3, from: 0.2, over: 1.25 });
    card.add(sq(barX + i * step, barY, size, P.accent, { rx: 4, cls: `an ${kf}` }));
  }

  const kfDone = card.kfFade(3.35, { rise: 0.4, dy: 10 });
  card.add(card.text(1232, 86, done, { size: 20, weight: 700, fill: P.accent, anchor: 'end', cls: `an ${kfDone}` }));

  return { svg: await card.render(), alt };
}

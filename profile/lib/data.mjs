// Data layer: reads profile/data/github.json (written by fetch.mjs) and provides
// streak / language / project / photo helpers used by the cards.
// Nothing here invents numbers: when github.json is missing, loadData returns null
// and the numeric cards render an "Awaiting GitHub token / sync" placeholder.
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { profileDir } from './kit.mjs';

export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const now = new Date();
export const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

export function fmtDay(iso) {
  const [, m, d] = iso.split('-').map(Number);
  return `${MONTHS[m - 1]} ${d}`;
}

export function fmtRange(days, start, end) {
  return `${fmtDay(days[start].date)} - ${fmtDay(days[end].date)}`;
}

export async function loadData() {
  try {
    const raw = JSON.parse(await fs.readFile(path.join(profileDir, 'data', 'github.json'), 'utf8'));
    if (raw && Array.isArray(raw.contributions?.days) && raw.contributions.days.length && raw.stats) {
      const days = raw.contributions.days
        .map((d) => ({ date: String(d.date), count: Number(d.count) || 0 }))
        .sort((a, b) => a.date.localeCompare(b.date));
      return {
        days,
        stats: {
          commits: Number(raw.stats.commits) || 0,
          prs: Number(raw.stats.prs) || 0,
          issues: Number(raw.stats.issues) || 0,
          stars: Number(raw.stats.stars) || 0,
          repos: Number(raw.stats.repos) || 0,
        },
        languages: Array.isArray(raw.languages)
          ? raw.languages.filter((l) => l && Number(l.size) > 0).map((l) => ({ name: String(l.name), size: Number(l.size) }))
          : [],
        followers: Number(raw.profile?.followers) || 0,
        fetchedAt: raw.fetchedAt || null,
      };
    }
    console.warn('profile/data/github.json is incomplete - numeric cards will show the awaiting placeholder.');
  } catch (error) {
    if (error.code !== 'ENOENT') {
      console.warn(`Could not read profile/data/github.json (${error.message}) - numeric cards will show the awaiting placeholder.`);
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// Streaks
// ---------------------------------------------------------------------------

export function streakStats(days) {
  let longest = { len: 0, start: null, end: null };
  let runStart = -1;
  days.forEach((d, i) => {
    if (d.count > 0) {
      if (runStart < 0) runStart = i;
      const len = i - runStart + 1;
      if (len > longest.len) longest = { len, start: runStart, end: i };
    } else {
      runStart = -1;
    }
  });

  // Ignore future days the calendar API might include, and today if it is still at zero.
  let lastEligible = days.length - 1;
  while (lastEligible >= 0 && days[lastEligible].date > todayStr) lastEligible--;
  let e = lastEligible;
  if (e >= 0 && days[e].date === todayStr && days[e].count === 0) e--;
  let s = e;
  while (s >= 0 && days[s].count > 0) s--;
  const current =
    e >= 0 && days[e].count > 0 ? { len: e - s, start: s + 1, end: e } : { len: 0, start: null, end: null };

  return { longest, current, total: days.reduce((sum, d) => sum + d.count, 0) };
}

// ---------------------------------------------------------------------------
// Languages -> up to 4 languages + "Other", allocated onto 100 squares (1 square = 1%)
// ---------------------------------------------------------------------------

export function languageCategories(languages) {
  const sorted = languages.filter((l) => l.size > 0).sort((a, b) => b.size - a.size);
  const total = sorted.reduce((sum, l) => sum + l.size, 0);
  if (!total) return [];
  let entries =
    sorted.length > 4
      ? [...sorted.slice(0, 4), { name: 'Other', size: sorted.slice(4).reduce((sum, l) => sum + l.size, 0) }]
      : sorted;
  entries = entries.map((e) => ({ name: e.name, exact: (e.size / total) * 100 }));
  const squares = entries.map((e) => Math.floor(e.exact));
  const remaining = 100 - squares.reduce((a, b) => a + b, 0);
  const order = entries.map((e, i) => ({ i, frac: e.exact - squares[i] })).sort((a, b) => b.frac - a.frac);
  for (let k = 0; k < remaining; k++) squares[order[k % order.length].i]++;
  for (let i = 0; i < entries.length; i++) {
    if (squares[i] === 0) {
      const donor = squares.indexOf(Math.max(...squares));
      if (squares[donor] > 1) {
        squares[donor]--;
        squares[i]++;
      }
    }
  }
  return entries.map((e, i) => ({ name: e.name, pct: squares[i] }));
}

// ---------------------------------------------------------------------------
// Projects: exactly the projects listed in profile/config.json (never padded,
// never filled from fetched repositories)
// ---------------------------------------------------------------------------

export function buildProjects(config) {
  return (config.projects ?? [])
    .filter((p) => p && p.name)
    .map((p) => ({
      name: String(p.name),
      url: p.url || null,
      description: p.description || 'No description provided.',
      language: p.language || 'Code',
      tags: Array.isArray(p.tags) ? p.tags.map(String) : [],
      href: p.url || null,
    }));
}

// ---------------------------------------------------------------------------
// Photo: crop to the face, flood-fill the background (dark or light),
// quantise to 40x40 levels (0 = background, 1..7 = shades)
// ---------------------------------------------------------------------------

export async function photoLevels(photoPath, mode = 'dark') {
  const meta = await sharp(photoPath).metadata();
  const side = Math.round(meta.width * 0.65);
  const left = Math.round(meta.width * 0.205);
  const top = Math.round(meta.height * 0.125);
  const { data, info } = await sharp(photoPath)
    .extract({ left, top, width: side, height: side })
    .greyscale()
    .resize(40, 40, { fit: 'fill' })
    .raw()
    .toBuffer({ resolveWithObject: true });

  const N = 40;
  const channels = info.channels || 1;
  const lum = Array.from({ length: N * N }, (_, i) => data[i * channels]);

  // Detect border brightness to handle both dark and light photo backgrounds.
  const borderVals = [];
  for (let i = 0; i < N; i++) {
    borderVals.push(lum[i], lum[(N - 1) * N + i], lum[i * N], lum[i * N + (N - 1)]);
  }
  const borderMean = borderVals.reduce((a, b) => a + b, 0) / borderVals.length;
  const isLightBg = borderMean > 170;

  const bg = new Array(N * N).fill(false);
  const queue = [];
  const push = (i) => {
    if (bg[i]) return;
    const matchesBg = isLightBg ? lum[i] > 212 : lum[i] < 44;
    if (matchesBg) {
      bg[i] = true;
      queue.push(i);
    }
  };
  for (let x = 0; x < N; x++) {
    push(x);
    push((N - 1) * N + x);
  }
  for (let y = 0; y < N; y++) {
    push(y * N);
    push(y * N + N - 1);
  }
  while (queue.length) {
    const i = queue.pop();
    const x = i % N;
    const y = (i / N) | 0;
    if (x > 0) push(i - 1);
    if (x < N - 1) push(i + 1);
    if (y > 0) push(i - N);
    if (y < N - 1) push(i + N);
  }

  let lo = 255;
  let hi = 0;
  for (let i = 0; i < N * N; i++) {
    if (!bg[i]) {
      lo = Math.min(lo, lum[i]);
      hi = Math.max(hi, lum[i]);
    }
  }

  const gamma = mode === 'light' ? 1.25 : 1.0;
  const levels = new Array(N * N).fill(0);
  for (let i = 0; i < N * N; i++) {
    if (bg[i]) continue;
    const norm = Math.max(0, Math.min(1, (lum[i] - lo) / Math.max(1, hi - lo)));
    const curved = Math.pow(norm, gamma);
    levels[i] = 1 + Math.round(curved * 6);
  }
  return levels;
}
#!/usr/bin/env node
// Validates every generated SVG card (well-formed XML, self-contained, animated with CSS only)
// and checks that README.md + preview.html only point at files that exist.

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SaxesParser } from 'saxes';
import sharp from 'sharp';

const profileDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.dirname(profileDir);
const cardsDir = path.join(profileDir, 'cards');

const problems = [];
const fail = (message) => problems.push(message);

async function parseSvg(text, file) {
  return new Promise((resolve, reject) => {
    const parser = new SaxesParser({ xmlns: true });
    const tags = [];
    let root = null;
    let textContent = '';
    parser.on('error', (error) => reject(new Error(`${file}: ${error.message}`)));
    parser.on('opentag', (tag) => {
      tags.push(tag);
      if (!root) root = tag;
    });
    parser.on('text', (value) => {
      textContent += value;
    });
    parser.on('end', () => resolve({ root, tags, textContent }));
    parser.write(text).close();
  });
}

async function checkSvg(fileName) {
  const full = path.join(cardsDir, fileName);
  const text = await fs.readFile(full, 'utf8');
  const visibleText = text.replace(/base64,[A-Za-z0-9+/=]+/g, '');
  if (/sample-project|sample data|DSAI/i.test(visibleText)) {
    fail(`${fileName}: contains old sample/DSAI copy`);
  }

  let parsed;
  try {
    parsed = await parseSvg(text, fileName);
  } catch (error) {
    fail(error.message);
    return;
  }

  const { root, tags } = parsed;
  if (!root || root.name !== 'svg') fail(`${fileName}: root element is not <svg>`);
  if (root?.attributes?.xmlns?.value !== 'http://www.w3.org/2000/svg') fail(`${fileName}: missing SVG namespace`);
  for (const attr of ['width', 'height', 'viewBox']) {
    if (!root?.attributes?.[attr]) fail(`${fileName}: <svg> is missing ${attr}`);
  }

  const title = tags.find((tag) => tag.name === 'title');
  if (!title) fail(`${fileName}: missing <title>`);

  for (const tag of tags) {
    if (tag.name === 'script') fail(`${fileName}: contains <script>`);
    if (tag.name === 'foreignObject') fail(`${fileName}: contains <foreignObject>`);
    if (tag.name === 'image') fail(`${fileName}: contains <image>`);
    for (const [name, attr] of Object.entries(tag.attributes ?? {})) {
      const value = String(attr.value ?? '');
      if (/^on/i.test(name)) fail(`${fileName}: event handler attribute ${name}`);
      if (/^(href|xlink:href)$/i.test(name) && !value.startsWith('#')) {
        fail(`${fileName}: external reference ${name}="${value}"`);
      }
      if (name === 'src' && !value.startsWith('data:')) fail(`${fileName}: external src="${value}"`);
    }
  }

  if (!/@font-face\s*\{[^}]*data:font\/woff2;base64,[A-Za-z0-9+/=]+/.test(text)) {
    fail(`${fileName}: JetBrains Mono is not embedded as base64 woff2`);
  }
  if (/\bJetBrains Mono\b/.test(text) && !/@font-face/.test(text)) {
    fail(`${fileName}: references JetBrains Mono without embedding it`);
  }
  if (/:hover\b/.test(text)) fail(`${fileName}: contains :hover`);
  if (/@import\b/.test(text)) fail(`${fileName}: contains @import`);
  if (/url\(\s*['"]?(?!#|data:)/.test(text)) fail(`${fileName}: references an outside url()`);
  if (!/@keyframes\s+[a-zA-Z0-9_-]+\s*\{/.test(text)) fail(`${fileName}: has no CSS keyframes`);
  const durations = [...text.matchAll(/animation-duration:\s*([\d.]+)s/g)].map((m) => Number(m[1]));
  if (!durations.length) fail(`${fileName}: no animation-duration found`);
  for (const duration of durations) {
    if (duration < 10 || duration > 14) fail(`${fileName}: loop duration ${duration}s is outside 10-14s`);
  }
  if (!/prefers-reduced-motion\s*:\s*reduce/.test(text)) {
    fail(`${fileName}: missing prefers-reduced-motion handling`);
  }

  // Make sure a static SVG renderer (librsvg via sharp) can draw it too.
  try {
    const png = await sharp(Buffer.from(text), { density: 72 }).png().toBuffer();
    if (!png.length) fail(`${fileName}: rasterised to an empty image`);
  } catch (error) {
    fail(`${fileName}: could not be rendered by sharp/librsvg: ${error.message}`);
  }
}

async function checkHtml(filePath, label, { preview = false } = {}) {
  const text = await fs.readFile(filePath, 'utf8');
  if (/sample-project|sample data|DSAI/i.test(text)) fail(`${label}: contains old sample/DSAI copy`);
  const imgTags = [...text.matchAll(/<img\b[^>]*>/g)].map((m) => m[0]);
  if (!imgTags.length) fail(`${label}: no <img> tags found`);

  const baseDir = preview ? profileDir : rootDir;
  let checked = 0;
  for (const tag of imgTags) {
    const src = tag.match(/\bsrc="([^"]+)"/)?.[1];
    const alt = tag.match(/\balt="([^"]*)"/)?.[1];
    const width = tag.match(/\bwidth="([^"]+)"/)?.[1];
    if (!src) {
      fail(`${label}: <img> without src`);
      continue;
    }
    if (!alt) fail(`${label}: <img src="${src}"> has no alt text`);
    if (!width) fail(`${label}: <img src="${src}"> has no width`);
    if (!preview && src.includes('-light.svg') && !text.includes(src.replace('-light.svg', '-dark.svg'))) {
      fail(`${label}: ${src} has no dark-mode source`);
    }
    try {
      await fs.access(path.join(baseDir, src));
      checked += 1;
    } catch {
      fail(`${label}: referenced image is missing: ${src}`);
    }
  }

  const sources = [...text.matchAll(/<source\b[^>]*>/g)].map((m) => m[0]);
  for (const tag of sources) {
    const srcset = tag.match(/\bsrcset="([^"]+)"/)?.[1];
    const media = tag.match(/\bmedia="([^"]+)"/)?.[1];
    if (!srcset || !media) fail(`${label}: <source> without media/srcset`);
    if (srcset) {
      try {
        await fs.access(path.join(baseDir, srcset));
      } catch {
        fail(`${label}: <source> image is missing: ${srcset}`);
      }
    }
  }
  return checked;
}

async function main() {
  let files;
  try {
    files = (await fs.readdir(cardsDir)).filter((name) => name.endsWith('.svg')).sort();
  } catch {
    console.error('No profile/cards directory. Run "node profile/render.mjs" first.');
    process.exit(1);
  }
  if (!files.length) fail('profile/cards contains no SVG files');

  for (const file of files) await checkSvg(file);

  let readmeImages = 0;
  try {
    readmeImages = await checkHtml(path.join(rootDir, 'README.md'), 'README.md');
  } catch (error) {
    if (error.code === 'ENOENT') fail('README.md is missing');
    else throw error;
  }

  let previewImages = 0;
  try {
    previewImages = await checkHtml(path.join(profileDir, 'preview.html'), 'profile/preview.html', { preview: true });
  } catch (error) {
    if (error.code === 'ENOENT') fail('profile/preview.html is missing (run render.mjs)');
    else throw error;
  }

  if (problems.length) {
    console.error(`Found ${problems.length} problem(s):`);
    for (const problem of problems) console.error(` - ${problem}`);
    process.exit(1);
  }
  console.log(`OK: ${files.length} SVG cards are valid XML, self-contained and animated with CSS only.`);
  console.log(`OK: README.md references ${readmeImages} existing images; preview.html references ${previewImages}.`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

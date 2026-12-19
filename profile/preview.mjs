#!/usr/bin/env node
// Tiny static server for the generated preview page (profile/preview.html).
// Usage: node profile/preview.mjs   -> http://localhost:4173/

import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const profileDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.dirname(profileDir);
const port = Number(process.env.PORT || 4173);
const host = '127.0.0.1';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.json': 'application/json; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
};

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host || host}`);
    let pathname = decodeURIComponent(url.pathname);
    if (pathname === '/') {
      // Redirect so the page's relative "cards/..." links resolve under /profile/.
      res.writeHead(302, { Location: '/profile/preview.html' });
      res.end();
      return;
    }
    if (pathname === '/profile') {
      res.writeHead(302, { Location: '/profile/preview.html' });
      res.end();
      return;
    }

    const filePath = path.resolve(rootDir, `.${pathname}`);
    if (filePath !== rootDir && !filePath.startsWith(rootDir + path.sep)) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Forbidden');
      return;
    }

    const data = await fs.readFile(filePath);
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': 'no-store',
      'Access-Control-Allow-Origin': '*',
    });
    res.end(data);
  } catch (error) {
    const missing = error.code === 'ENOENT';
    res.writeHead(missing ? 404 : 500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(missing ? 'Not found. Did you run "node profile/render.mjs" first?' : `Server error: ${error.message}`);
  }
});

server.listen(port, host, () => {
  console.log(`Profile cards preview: http://localhost:${port}/`);
  console.log(`Serving ${rootDir}`);
});

import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, isAbsolute, relative, resolve } from 'node:path';
import { loadEnvFile } from 'node:process';
import { fileURLToPath } from 'node:url';
import { fromLive } from './lib/countries.mjs';

try {
  loadEnvFile(fileURLToPath(new URL('./.env', import.meta.url)));
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}

const publicRoot = fileURLToPath(new URL('./public/', import.meta.url));
const port = Number(process.env.PORT || 3000);
const host = process.env.HOST || '127.0.0.1';
const countryKey = process.env.RESTCOUNTRIES_API_KEY?.trim();
const countriesPath = '/data/countries.json';
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

let cachedLive = null;
let nextRefresh = 0;
let pendingRefresh = null;

async function fetchLiveCountries() {
  const countries = new Map();
  const limit = 100;
  const signal = AbortSignal.timeout(7_000);
  for (let offset = 0; offset < 1_000; offset += limit) {
    const url = new URL('https://api.restcountries.com/countries/v5');
    url.search = new URLSearchParams({
      limit,
      offset,
      response_fields: 'names.common,names.official,names.alternates,codes.alpha_2,codes.alpha_3,capitals,region,population,area.kilometers,flag.url_svg',
    });
    const response = await fetch(url, { signal, headers: { Authorization: `Bearer ${countryKey}` } });
    if (!response.ok) throw new Error(`REST Countries returned HTTP ${response.status}`);
    const { data } = await response.json();
    if (data?._demo || !Array.isArray(data?.objects)) throw new Error('Full country data was not returned');

    for (const raw of data.objects) {
      const country = fromLive(raw);
      if (country) countries.set(country.code, country);
    }

    if (data.objects.length < limit || offset + data.objects.length >= (data.meta?.total ?? Infinity)) {
      if (countries.size === 0) throw new Error('The country list was empty');
      return JSON.stringify({ source: 'live', countries: [...countries.values()] });
    }
  }
  throw new Error('REST Countries returned too many pages');
}

function liveOrSnapshot() {
  if (!countryKey || Date.now() < nextRefresh) return cachedLive;
  if (!pendingRefresh) {
    pendingRefresh = fetchLiveCountries()
      .then((data) => {
        cachedLive = data;
        nextRefresh = Date.now() + 60 * 60_000;
        return cachedLive;
      })
      .catch((error) => {
        console.warn(`Live country refresh unavailable (${error.message}); using ${cachedLive ? 'cached data' : 'the bundled snapshot'}.`);
        nextRefresh = Date.now() + 5 * 60_000;
        return cachedLive;
      })
      .finally(() => { pendingRefresh = null; });
  }
  return pendingRefresh;
}

const server = createServer(async (request, response) => {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.writeHead(405, { Allow: 'GET, HEAD' }).end();
    return;
  }

  let path;
  try {
    path = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
  } catch {
    response.writeHead(400).end('Bad request');
    return;
  }

  if (path.endsWith('/')) path += 'index.html';
  const file = resolve(publicRoot, `.${path}`);
  const subpath = relative(publicRoot, file);
  const type = mime[extname(file)];
  if (!type || !subpath || subpath.startsWith('..') || isAbsolute(subpath)) {
    response.writeHead(404).end('Not found');
    return;
  }

  try {
    const live = path === countriesPath ? await liveOrSnapshot() : null;
    const body = live ?? await readFile(file);
    response.writeHead(200, {
      'Content-Type': type,
      'Content-Length': Buffer.byteLength(body),
      'Cache-Control': path.startsWith('/assets/') ? 'public, max-age=3600' : 'no-cache',
      'X-Content-Type-Options': 'nosniff',
    }).end(request.method === 'HEAD' ? undefined : body);
  } catch (error) {
    const missing = ['ENOENT', 'ENOTDIR', 'EISDIR'].includes(error.code);
    response.writeHead(missing ? 404 : 500).end(missing ? 'Not found' : 'Unable to serve this file');
  }
});

server.listen(port, host, () => {
  console.log(`Atlas & Air is running at http://${host}:${server.address().port}`);
});

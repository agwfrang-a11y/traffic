// Shared helpers for the data jobs. Runs on GitHub Actions (Node 22), no packages needed.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';

export const UA = { 'User-Agent': 'traffic-app/1.0 (personal, non-commercial)' };

// Fetch with retries: some sites drop the first connection from cloud runners.
export async function fetchText(url, opts = {}, tries = 5) {
  let last;
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url, { ...opts, headers: { ...UA, ...(opts.headers || {}) }, signal: AbortSignal.timeout(30000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return await r.text();
    } catch (e) {
      last = e;
      await new Promise(s => setTimeout(s, 3000 * (i + 1)));
    }
  }
  throw new Error(`${new URL(url).host}: ${last?.cause?.code || last?.message}`);
}
export const fetchJson = async (url, opts) => JSON.parse(await fetchText(url, opts));

export async function readJson(path, fallback) {
  try { return JSON.parse(await readFile(path, 'utf8')); } catch { return fallback; }
}
export async function writeJson(path, data) {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, JSON.stringify(data, null, 1) + '\n');
}

export const loadAreas = async () => (await readJson(new URL('../config/areas.json', import.meta.url), { areas: [] })).areas;
export const inBox = (lat, lon, [s, w, n, e]) => lat >= s && lat <= n && lon >= w && lon <= e;
export function areaFor(lat, lon, areas) {
  const a = areas.find(a => inBox(lat, lon, a.bbox));
  return a ? a.id : null;
}
export function unionBox(areas) {
  return areas.reduce((b, a) => [Math.min(b[0], a.bbox[0]), Math.min(b[1], a.bbox[1]), Math.max(b[2], a.bbox[2]), Math.max(b[3], a.bbox[3])],
    [90, 180, -90, -180]);
}

// Distances in metres.
const R = 6371000, rad = d => d * Math.PI / 180;
export function dist(aLat, aLon, bLat, bLon) {
  const dLat = rad(bLat - aLat), dLon = rad(bLon - aLon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
// Shortest distance from a point to a polyline of [lat, lon] points (flat-earth, fine at city scale).
export function distToLine(lat, lon, line) {
  const kx = Math.cos(rad(lat)) * R * Math.PI / 180, ky = R * Math.PI / 180;
  let best = Infinity;
  for (let i = 1; i < line.length; i++) {
    const [aLat, aLon] = line[i - 1], [bLat, bLon] = line[i];
    const ax = (aLon - lon) * kx, ay = (aLat - lat) * ky, bx = (bLon - lon) * kx, by = (bLat - lat) * ky;
    const dx = bx - ax, dy = by - ay, len = dx * dx + dy * dy;
    let t = len ? -(ax * dx + ay * dy) / len : 0;
    t = Math.max(0, Math.min(1, t));
    const px = ax + t * dx, py = ay + t * dy;
    best = Math.min(best, Math.hypot(px, py));
  }
  return best;
}

// UK local time parts (handles GMT/BST).
export function london(d = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/London', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(d).map(x => [x.type, x.value]));
  return { day: p.weekday, hour: +p.hour, minute: +p.minute, mins: +p.hour * 60 + +p.minute, weekday: !['Sat', 'Sun'].includes(p.weekday) };
}

export const decode = s => String(s ?? '')
  .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;|&#x27;|&apos;/gi, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
  .replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

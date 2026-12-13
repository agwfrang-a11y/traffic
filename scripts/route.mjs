// Builds the route lines and work zones used for alerts, from the private ROUTE_CONFIG secret.
// The result is kept in .state (GitHub Actions cache), never committed, so the route stays private.
import { createHash } from 'node:crypto';
import { fetchJson, readJson, writeJson, dist } from './lib.mjs';

const STATE = '.state/route.json';
const sleep = ms => new Promise(s => setTimeout(s, ms));

async function resolvePoint(p, places) {
  if (Array.isArray(p)) return { ll: p, priv: false };
  if (typeof p === 'string' && places[p]) return resolvePoint(places[p], places);
  if (p && p.q) {
    for (const q of [].concat(p.q)) {
      const r = await fetchJson(`https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=gb&q=${encodeURIComponent(q)}`);
      await sleep(1100); // Nominatim allows one request a second
      if (r[0]) return { ll: [+r[0].lat, +r[0].lon], priv: !!p.private, label: q };
    }
    throw new Error(p.private ? 'A private place could not be found' : `Place not found: ${[].concat(p.q).join(' / ')}`);
  }
  throw new Error('Bad point in ROUTE_CONFIG');
}

async function routeLine(points) {
  const coords = points.map(([la, lo]) => `${lo},${la}`).join(';');
  const r = await fetchJson(`https://router.project-osrm.org/route/v1/driving/${coords}?overview=full&geometries=geojson`);
  if (!r.routes?.[0]) throw new Error('No route found');
  const rt = r.routes[0];
  return { line: rt.geometry.coordinates.map(([lo, la]) => [+la.toFixed(5), +lo.toFixed(5)]), km: rt.distance / 1000, min: rt.duration / 60 };
}

async function sectorBox(sector) {
  const r = await fetchJson(`https://api.postcodes.io/postcodes?q=${encodeURIComponent(sector)}&limit=100`);
  const pts = (r.result || []).filter(x => x.postcode.replace(/\s+/g, ' ').startsWith(sector) && x.latitude);
  if (!pts.length) throw new Error(`No postcodes found for ${sector}`);
  const pad = 0.003; // about 300 m
  return [Math.min(...pts.map(p => p.latitude)) - pad, Math.min(...pts.map(p => p.longitude)) - pad,
          Math.max(...pts.map(p => p.latitude)) + pad, Math.max(...pts.map(p => p.longitude)) + pad];
}

export async function loadRoute() {
  const raw = process.env.ROUTE_CONFIG;
  if (!raw) return null;
  const cfg = JSON.parse(raw);
  const hash = createHash('sha256').update(raw).digest('hex').slice(0, 16);
  const cached = await readJson(STATE, null);
  if (cached?.hash === hash) return cached;

  const places = cfg.places || {};
  const legs = [];
  for (const leg of cfg.legs || []) {
    const pts = [];
    for (const p of [leg.from, ...(leg.via || []), leg.to]) {
      const r = await resolvePoint(p, places);
      if (!r.priv) console.log(`  point ${r.label || ''} ${r.ll.join(',')}`);
      pts.push(r.ll);
    }
    const rt = await routeLine(pts);
    console.log(`Leg "${leg.name}": ${rt.km.toFixed(1)} km, about ${Math.round(rt.min)} min`);
    legs.push({ name: leg.name, window: leg.window, line: rt.line });
  }
  const zones = [];
  for (const z of cfg.zones || []) {
    const boxes = [];
    for (const s of z.sectors) boxes.push(await sectorBox(s));
    console.log(`Zone "${z.name}": ${boxes.length} postcode sectors`);
    zones.push({ name: z.name, window: z.window, boxes });
  }
  const out = { hash, built: new Date().toISOString(), bufferM: cfg.bufferM || 400, lookaheadMin: cfg.lookaheadMin ?? 90, legs, zones };
  await writeJson(STATE, out);
  return out;
}


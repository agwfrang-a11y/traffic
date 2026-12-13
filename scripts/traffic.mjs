// Hourly job: collects accidents, congestion, closures and roadworks for the covered areas into data/incidents.json,
// then sends a push alert (ntfy) for anything new on Andrew's route or work area during driving hours.
// Never log route details: once the repo is public, Actions logs are public too.
import { fetchText, fetchJson, loadAreas, unionBox, areaFor, writeJson, readJson, distToLine, inBox, london, decode } from './lib.mjs';
import { loadRoute } from './route.mjs';

const areas = await loadAreas();
const box = unionBox(areas);
const now = new Date();
const errors = [];

/* ---------- Traffic Wales (motorways and trunk roads, official) ---------- */
const TW_FEEDS = [
  { url: 'https://traffic.wales/feeds/incidents-events/rss.xml', kind: 'incident' },
  { url: 'https://traffic.wales/feeds/roadworks/rss.xml', kind: 'roadworks' },
];
const ukDate = s => { // "16/12/2026 20:00" (UK local) -> ISO
  const m = String(s || '').match(/(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{2})/);
  if (!m) return null;
  const [, d, mo, y, h, mi] = m.map(Number);
  const guess = new Date(Date.UTC(y, mo - 1, d, h, mi));
  const off = london(guess).hour - guess.getUTCHours(); // 0 in winter, 1 in summer
  return new Date(guess - ((off + 24) % 24) * 3600e3).toISOString();
};
function twKind(title, base) {
  const t = title.toLowerCase();
  if (/accident|collision|crash/.test(t)) return 'accident';
  if (/congestion|queue|slow traffic|delays/.test(t)) return 'congestion';
  if (/broken down|breakdown|vehicle fire|debris|flood|animal|spill/.test(t)) return 'hazard';
  if (base === 'roadworks' || /roadworks|maintenance|surfacing|surveys|works/.test(t)) return 'roadworks';
  if (/closed|closure/.test(t)) return 'closure';
  return base === 'incident' ? 'incident' : base;
}
async function trafficWales() {
  const out = [];
  for (const f of TW_FEEDS) {
    let xml;
    try { xml = await fetchText(f.url); } catch (e) { errors.push(`Traffic Wales: ${e.message}`); continue; }
    for (const [, item] of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
      const tag = n => decode((item.match(new RegExp(`<${n}[^>]*>([\\s\\S]*?)</${n}>`)) || [])[1]);
      const pt = tag('georss:point').split(/\s+/).map(Number);
      if (pt.length !== 2 || !pt.every(isFinite)) continue;
      const [lat, lon] = pt;
      const area = areaFor(lat, lon, areas);
      if (!area) continue;
      const title = tag('title').replace(/\s*:\s*$/, '');
      const desc = tag('description');
      const parts = title.split(/\s:\s/);
      const sev = (desc.match(/Severity:\s*([^,]+)/) || [])[1]?.trim() || '';
      const kind = twKind(title, f.kind);
      out.push({
        id: 'tw-' + (tag('guid') || tag('link')),
        src: 'Traffic Wales', kind, road: parts[0] || '', title: parts.slice(1, 3).join(', ') || title, detail: parts.slice(3).join(' · '),
        lat, lon, area, severity: /closure|severe/i.test(sev) || kind === 'accident' ? 3 : 2,
        start: ukDate((desc.match(/Start time:\s*([^,]+)/) || [])[1]), end: ukDate((desc.match(/End Date:\s*([^,]+)/) || [])[1]),
        updated: tag('pubDate') ? new Date(tag('pubDate')).toISOString() : null, url: tag('link'),
      });
    }
  }
  return out;
}

/* ---------- TomTom (all roads incl. local; free key, optional) ---------- */
const TT_KIND = { 1: 'accident', 6: 'congestion', 7: 'closure', 8: 'closure', 9: 'roadworks', 14: 'hazard', 2: 'hazard', 3: 'hazard', 5: 'hazard', 11: 'hazard' };
async function tomtom() {
  const key = process.env.TOMTOM_KEY;
  if (!key) return [];
  const fields = '{incidents{type,geometry{type,coordinates},properties{id,iconCategory,magnitudeOfDelay,events{description},startTime,endTime,from,to,length,delay,roadNumbers,lastReportTime}}}';
  const url = `https://api.tomtom.com/traffic/services/5/incidentDetails?key=${encodeURIComponent(key)}&bbox=${box[1]},${box[0]},${box[3]},${box[2]}`
    + `&fields=${encodeURIComponent(fields)}&language=en-GB&timeValidityFilter=present`;
  let r;
  try { r = await fetchJson(url); } catch (e) { errors.push(`TomTom: ${e.message.replace(key, '***')}`); return []; }
  const out = [];
  for (const inc of r.incidents || []) {
    const p = inc.properties, kind = TT_KIND[p.iconCategory];
    if (!kind) continue;
    const delayMin = Math.round((p.delay || 0) / 60);
    if (kind === 'congestion' && p.magnitudeOfDelay < 2 && delayMin < 5) continue; // ignore light slow traffic
    if (kind === 'roadworks' && delayMin < 5) continue;                           // only roadworks that cause delays
    const g = inc.geometry, pts = g.type === 'Point' ? [g.coordinates] : g.coordinates;
    const line = pts.map(([lo, la]) => [+la.toFixed(5), +lo.toFixed(5)]);
    const [lat, lon] = line[Math.floor(line.length / 2)];
    const area = areaFor(lat, lon, areas);
    if (!area) continue;
    const step = Math.max(1, Math.ceil(line.length / 25));
    out.push({
      id: 'tt-' + p.id, src: 'TomTom', kind, road: (p.roadNumbers || []).join('/'),
      title: (p.events || []).map(e => e.description).filter(Boolean).join(', ') || kind,
      detail: [p.from && p.to ? `${p.from} to ${p.to}` : p.from || p.to, p.length ? `${(p.length / 1609).toFixed(1)} mi` : ''].filter(Boolean).join(' · '),
      lat, lon, line: line.filter((_, i) => i % step === 0 || i === line.length - 1), area,
      severity: kind === 'accident' || kind === 'closure' || p.magnitudeOfDelay >= 3 ? 3 : 2, delayMin,
      start: p.startTime || null, end: p.endTime || null, updated: p.lastReportTime || null, url: '',
    });
  }
  return out;
}

const incidents = [...await trafficWales(), ...await tomtom()]
  .filter(i => !i.end || new Date(i.end) > now)
  .map(i => ({ ...i, active: !i.start || new Date(i.start) <= now }));
const rank = { accident: 0, closure: 1, congestion: 2, hazard: 3, incident: 4, roadworks: 5 };
incidents.sort((a, b) => b.active - a.active || rank[a.kind] - rank[b.kind] || b.severity - a.severity);

await writeJson('data/incidents.json', {
  updated: now.toISOString(),
  sources: ['Traffic Wales', process.env.TOMTOM_KEY ? 'TomTom' : null].filter(Boolean),
  errors, incidents,
});
console.log(`Incidents: ${incidents.length} (${incidents.filter(i => i.active).length} active now)${errors.length ? ' | problems: ' + errors.join('; ') : ''}`);

/* ---------- Alerts ---------- */
const topic = process.env.NTFY_TOPIC;
const appUrl = process.env.APP_URL || '';
const t = london(now);
const force = process.env.FORCE_ALERTS === 'true';
if (!topic) { console.log('Alerts off: no NTFY_TOPIC secret yet'); process.exit(0); }
if (!force && (!t.weekday || t.mins < 5 * 60 + 45 || t.mins > 17 * 60)) { console.log('Outside driving hours: no alerts'); process.exit(0); }

const route = await loadRoute();
if (!route) { console.log('Alerts off: no ROUTE_CONFIG secret yet'); process.exit(0); }

const hm = s => { const [h, m] = s.split(':').map(Number); return h * 60 + m; };
const relevant = w => force || !w || (t.mins >= hm(w[0]) - route.lookaheadMin && t.mins <= hm(w[1]));
const camerasOnRoute = [];
function matches(i) {
  const hits = [];
  for (const leg of route.legs) {
    if (!relevant(leg.window)) continue;
    const near = (i.line?.length ? i.line : [[i.lat, i.lon]]).some(([la, lo]) => distToLine(la, lo, leg.line) <= route.bufferM);
    if (near) hits.push(leg.name);
  }
  for (const z of route.zones) if (relevant(z.window) && z.boxes.some(b => inBox(i.lat, i.lon, b))) hits.push(z.name);
  return hits;
}

const state = await readJson('.state/alerts.json', { sent: {}, summaryDay: '' });
const today = now.toISOString().slice(0, 10);
for (const [k, v] of Object.entries(state.sent)) if (Date.now() - new Date(v) > 2 * 864e5) delete state.sent[k];

async function push({ title, body, priority = 4, tags = [], click }) {
  const r = await fetch(`https://ntfy.sh/${encodeURIComponent(topic)}`, {
    method: 'POST', body,
    headers: { Title: title, Priority: String(priority), Tags: tags.join(','), ...(click ? { Click: click } : {}) },
  });
  if (!r.ok) throw new Error(`ntfy HTTP ${r.status}`);
}
const ICON = { accident: 'rotating_light', closure: 'no_entry', congestion: 'car', hazard: 'warning', roadworks: 'construction', incident: 'warning' };
const LABEL = { accident: 'Accident', closure: 'Road closed', congestion: 'Heavy traffic', hazard: 'Hazard', roadworks: 'Roadworks delay', incident: 'Incident' };
const mapsLink = i => `https://maps.apple.com/?ll=${i.lat},${i.lon}&q=${encodeURIComponent(LABEL[i.kind] || 'Traffic')}`;

let sent = 0;
const onRoute = [];
for (const i of incidents.filter(i => i.active && i.kind !== 'roadworks' || i.active && i.delayMin >= 5)) {
  const hits = matches(i);
  if (!hits.length) continue;
  onRoute.push(i);
  if (state.sent[i.id]) continue;
  const delay = i.delayMin ? ` (about ${i.delayMin} min delay)` : '';
  await push({
    title: `${LABEL[i.kind] || 'Traffic'}: ${i.road || i.title}`.slice(0, 120),
    body: `${i.title}${delay}${i.detail ? '\n' + i.detail : ''}\nOn: ${[...new Set(hits)].join(', ')}`,
    priority: i.severity >= 3 ? 5 : 4, tags: [ICON[i.kind] || 'warning'],
    click: appUrl ? `${appUrl}#now` : mapsLink(i),
  });
  state.sent[i.id] = now.toISOString();
  sent++;
}

// One morning summary per weekday on the first run after 6am, so silence never leaves you guessing.
if (!force && t.mins >= 6 * 60 && state.summaryDay !== today) {
  const cams = (await readJson('data/cameras.json', { cameras: [] })).cameras
    .filter(c => c.type === 'mobile' && route.legs.some(l => distToLine(c.lat, c.lon, l.line) <= 150));
  const names = cams.slice(0, 6).map(c => c.name.split(/[,/]/)[0].trim());
  await push({
    title: onRoute.length ? `Morning check: ${onRoute.length} issue${onRoute.length > 1 ? 's' : ''} on your route` : 'Morning check: your route is clear',
    body: `${onRoute.length ? onRoute.slice(0, 3).map(i => `${LABEL[i.kind]}: ${i.road || ''} ${i.title}`.trim()).join('\n') + '\n' : ''}`
      + `${cams.length} mobile camera sites on your routes${names.length ? ': ' + names.join(', ') + (cams.length > 6 ? '…' : '') : ''}`,
    priority: onRoute.length ? 4 : 3, tags: [onRoute.length ? 'warning' : 'white_check_mark'], click: appUrl || undefined,
  });
  state.summaryDay = today;
  sent++;
}
await writeJson('.state/alerts.json', state);
console.log(`Alerts sent: ${sent}`);

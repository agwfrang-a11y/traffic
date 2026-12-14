// Refreshes data/cameras.json from GoSafe's camera map (fixed, average, red-light and mobile van sites).
// The page embeds its markers as a JavaScript array of quoted strings; we read it as text and never run it.
import { fetchText, loadAreas, writeJson, readJson, decode } from './lib.mjs';

const SRC = 'https://www.gosafe.org/camera-map/';
const TYPES = { 'Mobile': 'mobile', 'Fixed': 'fixed', 'Average': 'average', 'Red-light': 'redlight', 'Speed on Green': 'speedongreen' };

const areas = await loadAreas();
function parse(html) {
  const block = html.match(/var pois = (\[[\s\S]*?\]);\s*\n/);
  if (!block) return [];
  // Since 14 Dec 2026 the list is valid JSON (double quotes). Older pages used single-quoted strings.
  let rows;
  try { rows = JSON.parse(block[1]); } catch {
    rows = [...block[1].matchAll(/\[([^\[\]]*)\]/g)]
      .map(r => [...r[1].matchAll(/'((?:[^'\\]|\\.)*)'/g)].map(x => x[1].replace(/\\(.)/g, '$1')));
  }
  if (!Array.isArray(rows)) return [];
  const cams = [];
  for (const [name, lat, lon, type, , , region, id, limit] of rows) {
    const area = areas.find(a => a.gosafe.includes(region));
    const la = +lat, lo = +lon;
    if (!area || !isFinite(la) || !isFinite(lo) || !TYPES[type]) continue;
    cams.push({ id: `gs${id}`, name: decode(String(name)), lat: la, lon: lo, type: TYPES[type], limit: +limit || null, area: area.id,
      url: `https://www.gosafe.org/camera-details?id=${encodeURIComponent(id)}` });
  }
  return cams;
}

// GoSafe sometimes serves the page with an empty camera list for a few minutes. Try a few times before giving up,
// and never replace good data with an empty list.
let cams = [], why = '';
const tries = +process.env.CAMERA_TRIES || 4;
for (let attempt = 1; attempt <= tries; attempt++) {
  try {
    const html = await fetchText(SRC + '?t=' + Date.now());
    cams = parse(html);
    why = `page ${html.length} bytes, camera list ${/var pois = /.test(html) ? 'present' : 'missing'}, ${cams.length} cameras in our areas`;
  } catch (e) { why = e.message; }
  if (cams.length >= 20) break;
  console.log(`Attempt ${attempt}: ${why}`);
  if (attempt < tries) await new Promise(r => setTimeout(r, 60000));
}
if (cams.length < 20) {
  console.log(`::warning::GoSafe camera list unavailable (${why}). Keeping the previous camera data.`);
  process.exit(0);
}

const old = await readJson('data/cameras.json', { cameras: [] });
const oldIds = new Set(old.cameras.map(c => c.id));
const added = cams.filter(c => !oldIds.has(c.id)).map(c => c.id);

await writeJson('data/cameras.json', {
  updated: new Date().toISOString(), source: 'GoSafe camera map', sourceUrl: SRC,
  newSinceLast: old.cameras.length ? added : [], cameras: cams,
});
const by = t => cams.filter(c => c.type === t).length;
console.log(`Cameras: ${cams.length} (mobile ${by('mobile')}, fixed ${by('fixed')}, average ${by('average')}, red-light ${by('redlight')}, speed-on-green ${by('speedongreen')}), new ${added.length}`);

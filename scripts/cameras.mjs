// Refreshes data/cameras.json from GoSafe's camera map (fixed, average, red-light and mobile van sites).
// The page embeds its markers as a JavaScript array of quoted strings; we read it as text and never run it.
import { fetchText, loadAreas, writeJson, readJson } from './lib.mjs';

const SRC = 'https://www.gosafe.org/camera-map/';
const TYPES = { 'Mobile': 'mobile', 'Fixed': 'fixed', 'Average': 'average', 'Red-light': 'redlight', 'Speed on Green': 'speedongreen' };

const areas = await loadAreas();
const html = await fetchText(SRC);
const block = html.match(/var pois = (\[[\s\S]*?\]);\s*\n/);
if (!block) throw new Error('GoSafe page layout changed: camera list not found');
const rows = [...block[1].matchAll(/\[([^\[\]]*)\]/g)]
  .map(r => [...r[1].matchAll(/'((?:[^'\\]|\\.)*)'/g)].map(x => x[1].replace(/\\(.)/g, '$1')));

const cams = [];
for (const [name, lat, lon, type, , , region, id, limit] of rows) {
  const area = areas.find(a => a.gosafe.includes(region));
  const la = +lat, lo = +lon;
  if (!area || !isFinite(la) || !isFinite(lo) || !TYPES[type]) continue;
  cams.push({ id: `gs${id}`, name: name.trim(), lat: la, lon: lo, type: TYPES[type], limit: +limit || null, area: area.id,
    url: `https://www.gosafe.org/camera-details?id=${encodeURIComponent(id)}` });
}
if (cams.length < 20) throw new Error(`Only ${cams.length} cameras found; not overwriting`);

const old = await readJson('data/cameras.json', { cameras: [] });
const oldIds = new Set(old.cameras.map(c => c.id));
const added = cams.filter(c => !oldIds.has(c.id)).map(c => c.id);

await writeJson('data/cameras.json', {
  updated: new Date().toISOString(), source: 'GoSafe camera map', sourceUrl: SRC,
  newSinceLast: old.cameras.length ? added : [], cameras: cams,
});
const by = t => cams.filter(c => c.type === t).length;
console.log(`Cameras: ${cams.length} (mobile ${by('mobile')}, fixed ${by('fixed')}, average ${by('average')}, red-light ${by('redlight')}, speed-on-green ${by('speedongreen')}), new ${added.length}`);

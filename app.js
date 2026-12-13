/* Traffic: Andrew's Cardiff and Newport cameras, incidents and alerts. Plain JS, no build step. */
{
'use strict';

/* ---------- Helpers ---------- */
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const safeUrl = u => /^https:\/\//i.test(u || '') ? u : '';
const store = {
  get(k, d){ try { const v = localStorage.getItem('tr.' + k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v){ try { localStorage.setItem('tr.' + k, JSON.stringify(v)); } catch {} },
};
function ago(iso){
  const t = new Date(iso); if (!iso || isNaN(t)) return '';
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m ago`;
  if (m < 1440) return `${Math.round(m / 60)}h ago`;
  return t.toLocaleDateString('en-GB', {day:'numeric', month:'short'});
}
const when = iso => { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleString('en-GB', {weekday:'short', day:'numeric', month:'short', hour:'2-digit', minute:'2-digit'}); };
const km = (aLat, aLon, bLat, bLon) => {
  const r = d => d * Math.PI / 180, dLat = r(bLat - aLat), dLon = r(bLon - aLon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(r(aLat)) * Math.cos(r(bLat)) * Math.sin(dLon / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
};
const miles = k => k < 0.16 ? `${Math.round(k * 1094)} yd` : `${(k * 0.621).toFixed(1)} mi`;

/* ---------- Labels ---------- */
const KIND = {
  accident:  {label:'Accident',     icon:'💥', color:'#d7262f'},
  closure:   {label:'Road closed',  icon:'⛔', color:'#d7262f'},
  congestion:{label:'Heavy traffic',icon:'🚗', color:'#f59f00'},
  hazard:    {label:'Hazard',       icon:'⚠️', color:'#f59f00'},
  incident:  {label:'Incident',     icon:'⚠️', color:'#f59f00'},
  roadworks: {label:'Roadworks',    icon:'🚧', color:'#868e96'},
};
const CAM = {
  mobile:      {label:'Mobile van site', short:'Vans',          icon:'🚐', color:'#7048e8'},
  fixed:       {label:'Fixed camera',    short:'Fixed',         icon:'📷', color:'#1c7ed6'},
  average:     {label:'Average speed',   short:'Average',       icon:'⏱️', color:'#0ca678'},
  redlight:    {label:'Red-light',       short:'Red-light',     icon:'🚦', color:'#e03131'},
  speedongreen:{label:'Speed on green',  short:'Speed on green',icon:'🚦', color:'#e8590c'},
};
const NAV = {
  apple:  {name:'Apple Maps',  url:(la, lo, q) => `https://maps.apple.com/?ll=${la},${lo}&q=${encodeURIComponent(q)}`},
  google: {name:'Google Maps', url:(la, lo) => `https://www.google.com/maps/search/?api=1&query=${la},${lo}`},
  waze:   {name:'Waze',        url:(la, lo) => `https://waze.com/ul?ll=${la},${lo}&navigate=no`},
};

/* ---------- State ---------- */
const S = {
  cams: null, inc: null, areas: [], err: '',
  area: store.get('area', 'all'),
  camTypes: store.get('camTypes', ['mobile', 'fixed', 'average', 'redlight', 'speedongreen']),
  nav: store.get('nav', 'apple'),
  q: '', here: null, map: null,
};

async function load(force){
  const opt = force ? {cache:'reload'} : {cache:'no-cache'};
  const get = p => fetch(p, opt).then(r => r.ok ? r.json() : Promise.reject(new Error(r.status)));
  try {
    const [cams, inc, cfg] = await Promise.all([get('data/cameras.json'), get('data/incidents.json'), get('config/areas.json')]);
    S.cams = cams; S.inc = inc; S.areas = cfg.areas; S.err = '';
  } catch (e) { S.err = 'Could not load the latest data. Showing what was saved.'; }
}

const areaName = id => (S.areas.find(a => a.id === id) || {}).name || id;
const inArea = x => S.area === 'all' || x.area === S.area;

function navLinks(la, lo, q){
  const order = [S.nav, ...Object.keys(NAV).filter(k => k !== S.nav)];
  return `<div class="go">${order.map((k, i) => `<a class="${i ? '' : 'main'}" href="${esc(NAV[k].url(la, lo, q))}" target="_blank" rel="noopener">${esc(NAV[k].name)}</a>`).join('')}</div>`;
}
function areaChips(){
  const all = [{id:'all', name:'All areas'}, ...S.areas];
  return `<div class="chips">${all.map(a => `<button class="day${S.area === a.id ? ' on' : ''}" data-area="${esc(a.id)}">${esc(a.name)}</button>`).join('')}</div>`;
}

/* ---------- Now ---------- */
function incidentItem(i){
  const k = KIND[i.kind] || KIND.incident;
  const pills = [
    i.severity >= 3 && i.active ? `<span class="pill hot">Serious</span>` : '',
    i.delayMin ? `<span class="pill">+${i.delayMin} min</span>` : '',
    `<span>${esc(areaName(i.area))}</span>`,
    !i.active && i.start ? `<span>Starts ${esc(when(i.start))}</span>` : '',
    i.end ? `<span>Until ${esc(when(i.end))}</span>` : '',
    `<span>${esc(i.src)}${i.updated ? ' · ' + esc(ago(i.updated)) : ''}</span>`,
  ].join('');
  const more = safeUrl(i.url) ? ` <a href="${esc(i.url)}" target="_blank" rel="noopener" style="color:var(--accent)">Details</a>` : '';
  return `<article class="item"><div class="ic k-${esc(i.kind)}">${k.icon}</div><div>
    <h3>${esc(k.label)}${i.road ? ': ' + esc(i.road) : ''}</h3>
    <p>${esc(i.title)}${i.detail ? ' · ' + esc(i.detail) : ''}${more}</p>
    <div class="meta">${pills}</div>${navLinks(i.lat, i.lon, `${k.label} ${i.road || ''}`.trim())}</div></article>`;
}
function renderNow(){
  if (!S.inc) return `<p class="note">Loading…</p>`;
  const list = S.inc.incidents.filter(inArea);
  const live = list.filter(i => i.active && (i.kind !== 'roadworks' || i.delayMin >= 5));
  const planned = list.filter(i => !live.includes(i));
  const serious = live.filter(i => i.severity >= 3).length;
  const status = live.length
    ? `<div class="status bad"><div class="big">⚠️</div><div><b>${live.length} live issue${live.length > 1 ? 's' : ''}${serious ? `, ${serious} serious` : ''}</b><span>Checked ${esc(ago(S.inc.updated))}</span></div></div>`
    : `<div class="status ok"><div class="big">✅</div><div><b>No live problems reported</b><span>Checked ${esc(ago(S.inc.updated))}</span></div></div>`;
  const vansNew = (S.cams?.newSinceLast || []).length;
  return `${areaChips()}${status}
    ${S.inc.errors?.length ? `<p class="note">Some sources didn't respond last time: ${esc(S.inc.errors.join('; '))}</p>` : ''}
    ${vansNew ? `<p class="note">${vansNew} new camera site${vansNew > 1 ? 's' : ''} added since the last refresh. <a href="#cameras" style="color:var(--accent)">See cameras</a></p>` : ''}
    <h2 class="sec">Live now <small>${live.length}</small></h2>
    ${live.map(incidentItem).join('') || `<p class="note">Nothing live in ${S.area === 'all' ? 'Cardiff or Newport' : esc(areaName(S.area))} right now.</p>`}
    <details class="more"><summary>Planned roadworks and closures (${planned.length})</summary>${planned.map(incidentItem).join('') || '<p class="note">None listed.</p>'}</details>
    <p class="updated">Sources: ${esc((S.inc.sources || []).join(', '))}. Updated hourly on weekdays.</p>`;
}

/* ---------- Cameras ---------- */
function cameraItem(c){
  const t = CAM[c.type];
  const d = S.here ? `<span class="pill">${esc(miles(km(S.here[0], S.here[1], c.lat, c.lon)))}</span>` : '';
  return `<article class="item"><div class="ic t-${esc(c.type)}">${t.icon}</div><div>
    <h3>${esc(c.name)}</h3>
    <div class="meta">${c.limit ? `<span class="pill lim">${esc(c.limit)}</span>` : ''}<span>${esc(t.label)}</span><span>${esc(areaName(c.area))}</span>${d}
    <a href="${esc(c.url)}" target="_blank" rel="noopener" style="color:var(--accent)">GoSafe</a></div>
    ${navLinks(c.lat, c.lon, c.name)}</div></article>`;
}
function renderCameras(){
  if (!S.cams) return `<p class="note">Loading…</p>`;
  const q = S.q.trim().toLowerCase();
  let list = S.cams.cameras.filter(c => inArea(c) && S.camTypes.includes(c.type) && (!q || c.name.toLowerCase().includes(q)));
  if (S.here) list = list.slice().sort((a, b) => km(S.here[0], S.here[1], a.lat, a.lon) - km(S.here[0], S.here[1], b.lat, b.lon));
  const types = Object.entries(CAM).map(([k, t]) => `<button class="day${S.camTypes.includes(k) ? ' on' : ''}" data-ctype="${k}">${t.icon} ${esc(t.short)}</button>`).join('');
  return `${areaChips()}<div class="chips">${types}</div>
    <input class="search" id="q" type="search" placeholder="Search a road or place" value="${esc(S.q)}" autocomplete="off">
    <div class="chips"><button class="day${S.here ? ' on' : ''}" id="near">📍 ${S.here ? 'Sorted by distance' : 'Sort by nearest to me'}</button></div>
    <h2 class="sec">${list.length} sites <small>Updated ${esc(ago(S.cams.updated))}</small></h2>
    <p class="note" style="text-align:left;padding-top:0">Mobile van sites are places GoSafe vans may use, not live van positions.</p>
    <div id="camlist">${list.slice(0, 150).map(cameraItem).join('') || '<p class="note">No cameras match.</p>'}</div>`;
}

/* ---------- Map ---------- */
function renderMap(){
  return `${areaChips()}<div class="legend">
    <span><i style="background:#d7262f"></i>Accident or closure</span><span><i style="background:#f59f00"></i>Traffic or hazard</span>
    <span><i style="background:#868e96"></i>Roadworks</span><span><i style="background:#7048e8"></i>Mobile van site</span><span><i style="background:#1c7ed6"></i>Fixed or other camera</span></div>
    <div id="map"></div>`;
}
function drawMap(){
  if (!window.L) { setTimeout(drawMap, 300); return; }
  if (S.map) { S.map.remove(); S.map = null; }
  const el = $('#map'); if (!el) return;
  const areas = S.area === 'all' ? S.areas : S.areas.filter(a => a.id === S.area);
  const b = areas.reduce((b, a) => [Math.min(b[0], a.bbox[0]), Math.min(b[1], a.bbox[1]), Math.max(b[2], a.bbox[2]), Math.max(b[3], a.bbox[3])], [90, 180, -90, -180]);
  const map = S.map = L.map(el, {zoomControl:false}).fitBounds([[b[0], b[1]], [b[2], b[3]]]);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {maxZoom:19, attribution:'© OpenStreetMap'}).addTo(map);
  const dot = (color, size = 16) => L.divIcon({className:'', html:`<div class="mk" style="background:${color};width:${size}px;height:${size}px"></div>`, iconSize:[size, size]});
  const pop = (title, sub, la, lo) => `<b>${esc(title)}</b><br>${esc(sub)}${navLinks(la, lo, title)}`;
  for (const c of (S.cams?.cameras || []).filter(inArea).filter(c => S.camTypes.includes(c.type)))
    L.marker([c.lat, c.lon], {icon:dot(CAM[c.type].color, 12)}).bindPopup(pop(c.name, `${CAM[c.type].label}${c.limit ? ' · ' + c.limit + ' mph' : ''}`, c.lat, c.lon)).addTo(map);
  for (const i of (S.inc?.incidents || []).filter(inArea)) {
    const k = KIND[i.kind] || KIND.incident;
    if (i.line?.length > 1) L.polyline(i.line, {color:k.color, weight:5, opacity:.8}).addTo(map);
    L.marker([i.lat, i.lon], {icon:dot(k.color, i.active ? 20 : 14), zIndexOffset:1000})
      .bindPopup(pop(`${k.label}${i.road ? ': ' + i.road : ''}`, i.title, i.lat, i.lon)).addTo(map);
  }
  if (S.here) L.circleMarker(S.here, {radius:7, color:'#fff', weight:2, fillColor:'#1c7ed6', fillOpacity:1}).addTo(map);
}

/* ---------- Settings ---------- */
function renderSettings(){
  const navs = Object.entries(NAV).map(([k, n]) => `<button class="day${S.nav === k ? ' on' : ''}" data-nav="${k}">${esc(n.name)}</button>`).join('');
  return `<div class="set">
    <h3>Open places in</h3><div class="radio">${navs}</div>
    <h3>Alerts on your iPhone</h3>
    <p>Alerts come through the free <b>ntfy</b> app, with a sound, when something affects your route or Newport work area on weekdays.</p>
    <ol><li>Install <a href="https://apps.apple.com/app/ntfy/id1625396347" style="color:var(--accent)">ntfy from the App Store</a> and allow notifications.</li>
    <li>Tap +, and subscribe to the private topic name Claude sent you.</li>
    <li>That's it. A morning check arrives just after 6am on weekdays.</li></ol>
    <h3>Data</h3>
    <p>Cameras: GoSafe camera map, refreshed twice a day${S.cams ? ` (last ${esc(ago(S.cams.updated))})` : ''}.<br>
    Traffic: Traffic Wales${(S.inc?.sources || []).includes('TomTom') ? ' and TomTom' : ''}, checked hourly on weekdays${S.inc ? ` (last ${esc(ago(S.inc.updated))})` : ''}.</p>
    <p>Covers: ${esc(S.areas.map(a => a.name).join(', '))}. More areas can be added later.</p>
  </div>`;
}

/* ---------- Router ---------- */
const VIEWS = {now:renderNow, cameras:renderCameras, map:renderMap, settings:renderSettings};
function render(){
  const tab = (location.hash.slice(1) || 'now');
  const view = VIEWS[tab] ? tab : 'now';
  document.querySelectorAll('.tabbar a').forEach(a => a.classList.toggle('on', a.dataset.tab === view));
  $('#view').innerHTML = (S.err ? `<p class="note">${esc(S.err)}</p>` : '') + VIEWS[view]();
  if (view === 'map') drawMap();
}
function rerenderList(){ // keep the search box focused while typing
  const el = $('#camlist'); if (!el) return render();
  const tmp = document.createElement('div'); tmp.innerHTML = renderCameras();
  el.replaceWith(tmp.querySelector('#camlist'));
  const h = $('.sec'); const nh = tmp.querySelector('.sec'); if (h && nh) h.replaceWith(nh);
}

document.addEventListener('click', e => {
  const t = e.target.closest('button'); if (!t) return;
  if (t.dataset.area) { S.area = t.dataset.area; store.set('area', S.area); render(); }
  else if (t.dataset.ctype) {
    const k = t.dataset.ctype;
    S.camTypes = S.camTypes.includes(k) ? S.camTypes.filter(x => x !== k) : [...S.camTypes, k];
    store.set('camTypes', S.camTypes); render();
  }
  else if (t.dataset.nav) { S.nav = t.dataset.nav; store.set('nav', S.nav); render(); }
  else if (t.id === 'near') {
    if (S.here) { S.here = null; render(); return; }
    t.textContent = '📍 Finding you…';
    navigator.geolocation?.getCurrentPosition(p => { S.here = [p.coords.latitude, p.coords.longitude]; render(); },
      () => { t.textContent = '📍 Location not allowed'; }, {enableHighAccuracy:false, timeout:10000, maximumAge:120000});
  }
});
document.addEventListener('input', e => { if (e.target.id === 'q') { S.q = e.target.value; rerenderList(); } });
$('#refresh').addEventListener('click', async () => {
  const b = $('#refresh'); b.classList.add('spin'); await load(true); b.classList.remove('spin'); render();
});
window.addEventListener('hashchange', render);
document.addEventListener('visibilitychange', async () => { if (!document.hidden) { await load(); render(); } });

(async () => {
  render(); await load(); render();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
}

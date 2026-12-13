const UA = {'User-Agent':'traffic-app (personal use)'};
async function get(u){ const r = await fetch(u,{headers:UA}); const t = await r.text(); console.log('\n=====', u, r.status, t.length); return t; }
let h = await get('https://www.gosafe.org/');
console.log([...new Set([...h.matchAll(/href="([^"]+)"/g)].map(m=>m[1]))].join('\n'));
for (const p of ['https://www.gosafe.org/camera-locations','https://www.gosafe.org/cameras','https://www.gosafe.org/camera-search']) { try { const t = await get(p); console.log(t.slice(0,3000)); } catch(e){console.log(e.message)} }
const rss = await get('https://traffic.wales/feeds/incidents-events/rss.xml'); console.log(rss.slice(0,4000));
for (const q of ['Newlands Road, Cardiff','Newport Retail Park, Newport','Duffryn, Newport','St Brides Wentloog']) {
  const t = await get('https://nominatim.openstreetmap.org/search?format=json&limit=3&q='+encodeURIComponent(q)); console.log(t.slice(0,1500)); await new Promise(r=>setTimeout(r,1200)); }

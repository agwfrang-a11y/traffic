const UA = {'User-Agent':'Mozilla/5.0 (traffic-app personal use)'};
async function get(u){ let r; for (let k=0;k<5;k++){ try { r = await fetch(u,{headers:UA, signal:AbortSignal.timeout(30000)}); break; } catch(e){ console.log('retry',u,e.cause?.code||e.message); await new Promise(s=>setTimeout(s,4000)); } } if(!r) return ''; const t = await r.text(); console.log('\n=====', u, r.status, t.length); return t; }
const h = await get('https://www.gosafe.org/camera-map/');
const m = h.match(/var pois = (\[[\s\S]*?\]);\s*\n/);
// Parse the quoted-string arrays as text; never execute page content.
const pois = [...m[1].matchAll(/\[([^\[\]]*)\]/g)].map(r=>[...r[1].matchAll(/'((?:[^'\\]|\\.)*)'/g)].map(x=>x[1]));
console.log('count', pois.length);
const c = (i)=>{const o={}; for(const p of pois) o[p[i]]=(o[p[i]]||0)+1; return o;};
console.log('type3', JSON.stringify(c(3))); console.log('type5', JSON.stringify(c(5))); console.log('region', JSON.stringify(c(6)));
console.log(pois.filter(p=>/Cardiff|Newport/i.test(p[6])).slice(0,15).map(p=>p.join(' | ')).join('\n'));
const np = pois.find(p=>/Newport/.test(p[6]));
if (np) {
  const d = await get('https://www.gosafe.org/camera-details?id='+np[7]);
  const b = d.replace(/<head>[\s\S]*?<\/head>/,'').replace(/<script[\s\S]*?<\/script>/g,'').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ');
  const k = b.search(/Speed Limit|Camera Type|Enforcement/i); console.log('DETAIL:', b.slice(Math.max(0,k-800), k+1500));
}
for (const f of ['roadworks','headlines']) { const t = await get(`https://traffic.wales/feeds/${f}/rss.xml`); const i = t.indexOf('<item'); console.log(t.slice(i, i+2500)); }

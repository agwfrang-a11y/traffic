const UA = {'User-Agent':'Mozilla/5.0 (traffic-app personal use)'};
async function get(u){ let r; for (let k=0;k<5;k++){ try { r = await fetch(u,{headers:UA, signal:AbortSignal.timeout(30000)}); break; } catch(e){ console.log('retry',u,e.cause?.code||e.message); await new Promise(s=>setTimeout(s,4000)); } } if(!r) return ''; const t = await r.text(); console.log('\n=====', u, r.status, t.length); return t; }
let h = await get('https://www.gosafe.org/camera-map/');
const body = h.replace(/<head>[\s\S]*?<\/head>/,'');
console.log('SCRIPTS:', [...h.matchAll(/<script[^>]*src="([^"]+)"/g)].map(m=>m[1]).join('\n'));
const i = body.search(/map|camera/i);
// print inline scripts and forms
for (const m of body.matchAll(/<script(?![^>]*src)[^>]*>([\s\S]*?)<\/script>/g)) if (m[1].trim()) console.log('INLINE:', m[1].slice(0,2500));
for (const m of body.matchAll(/<form[\s\S]*?<\/form>/g)) console.log('FORM:', m[0].slice(0,2500));
console.log('DATA-ATTRS:', [...body.matchAll(/data-[a-z-]+="[^"]{0,200}"/g)].map(m=>m[0]).filter(s=>/url|api|json|map|src/i.test(s)).slice(0,60).join('\n'));
console.log('URLS:', [...new Set([...body.matchAll(/["'](\/[^"' ]*(api|json|camera|map|umbraco|surface)[^"' ]*)["']/gi)].map(m=>m[1]))].join('\n'));
const rw = await get('https://traffic.wales/feeds/roadworks/rss.xml'); console.log(rw.slice(0,3500));

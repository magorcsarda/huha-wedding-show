// Csak az app vázát tárolja (mindig a legfrissebbet kéri le), adatot és dokumentumot soha.
const C='huha-shell';
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',e=>e.waitUntil(clients.claim()));
self.addEventListener('fetch',e=>{
  const u=new URL(e.request.url);
  if(e.request.method!=='GET'||u.origin!==location.origin||u.pathname.endsWith('version.json'))return;
  const key=u.origin+u.pathname;
  e.respondWith(fetch(key,{cache:'no-cache'}).then(r=>{if(r.ok){const c=r.clone();e.waitUntil(caches.open(C).then(x=>x.put(key,c)))}return r}).catch(async()=>(await caches.match(key))||Response.error()));
});

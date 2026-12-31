const cacheName='jizhe-6',files=['./','./index.html','./app.js','./manifest.webmanifest','./192.png?v=4','./512.png?v=4','./180.png?v=4']
self.oninstall=e=>e.waitUntil(caches.open(cacheName).then(c=>c.addAll(files)))
self.onactivate=e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('jizhe-')&&k!==cacheName).map(k=>caches.delete(k)))).then(()=>clients.claim()))
self.onfetch=e=>{
 if(e.request.method!=='GET'||new URL(e.request.url).origin!==location.origin)return
 e.respondWith(caches.match(e.request,{ignoreSearch:true}).then(r=>r||fetch(e.request)))
}

const cacheName='jizhe-14',files=['./','./index.html','./app.js','./transfer.js','./manifest.webmanifest','./192.png?v=4','./512.png?v=4','./180.png?v=4']
self.oninstall=e=>e.waitUntil((async()=>{
 const cache=await caches.open(cacheName)
 await cache.addAll(files.map(path=>new Request(new URL(path,self.location.href),{cache:'reload'})))
 await self.skipWaiting()
})())
self.onmessage=e=>{if(e.data==='ACTIVATE')e.waitUntil(self.skipWaiting())}
self.onactivate=e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('jizhe-')&&k!==cacheName).map(k=>caches.delete(k)))).then(()=>clients.claim()))
self.onfetch=e=>{
 if(e.request.method!=='GET'||new URL(e.request.url).origin!==location.origin)return
 e.respondWith(caches.open(cacheName).then(cache=>cache.match(e.request,{ignoreSearch:true})).then(r=>r||fetch(e.request)))
}

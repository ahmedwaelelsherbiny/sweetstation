/* Only the generic offline notice is cached. Orders, staff pages and API
   responses always come from the network and are never stored by this worker. */
'use strict';
const CACHE='sweetstation-offline-v1';
const offline=new URL('offline.html',self.registration.scope).href;
self.addEventListener('install',event=>{event.waitUntil(caches.open(CACHE).then(cache=>cache.add(offline)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',event=>{event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith('sweetstation-offline-')&&key!==CACHE).map(key=>caches.delete(key)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',event=>{
 const request=event.request;
 if(request.method!=='GET'||request.mode!=='navigate'||new URL(request.url).origin!==self.location.origin)return;
 event.respondWith(fetch(request).catch(()=>caches.open(CACHE).then(cache=>cache.match(offline)).then(response=>response||Response.error())));
});

// This site does not use a service worker. A site that was at this address
// before this one installed a worker that serves images from its own cache
// and never asks the server again, so a browser that still has it shows old
// files. A browser checks this address for a newer worker on each visit.
// This one replaces the old worker, deletes its caches and removes itself.
self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) await caches.delete(key);
    await self.registration.unregister();
    // Reload open pages so they come from the server, not the old cache.
    for (const client of await self.clients.matchAll({ type: 'window' })) {
      try { await client.navigate(client.url); } catch (error) { /* the page reloads on its next visit */ }
    }
  })());
});

// Serve a saved guide only when the network is unavailable. Never cache arbitrary requests.
const prefix = "yeonsam-guides:" + self.registration.scope;
self.addEventListener("install", event => event.waitUntil(self.skipWaiting()));
self.addEventListener("activate", event => event.waitUntil(self.clients.claim()));
self.addEventListener("fetch", event => {
    const request = event.request;
    if (request.method !== "GET" || !request.url.startsWith(self.registration.scope)) return;
    event.respondWith(fetch(request).catch(async () => {
        for (const name of await caches.keys()) {
            if (!name.startsWith(prefix)) continue;
            const response = await caches.match(request, {cacheName: name, ignoreSearch: true});
            if (response) return response;
        }
        return Response.error();
    }));
});

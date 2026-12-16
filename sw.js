// Values are supplied by the static exporter. Cache identity includes the deployment scope.
const namespace = 'ibe:' + self.registration.scope + ':'
const version = namespace + '432fdc47fea5e6c7'
const core = ["assets/index-CaIB6Qot.js","assets/index-DfIj8l09.css","book.svg","index.html","library/bells.json","library/catalog.json","library/platform.json","library/tide.en.json","library/tide.json","manifest.webmanifest"]
const atScope = (path) => new URL(path, self.registration.scope).href
self.addEventListener('install', (e) => {
  e.waitUntil(
    caches
      .open(version)
      .then((c) => c.addAll(core.map((path) => new Request(atScope(path), { cache: 'reload' })))),
  )
})
self.addEventListener('message', (e) => {
  if (e.data === 'apply') self.skipWaiting()
})
self.addEventListener('activate', (e) => {
  e.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (key.startsWith(namespace) && key !== version) await caches.delete(key)
      await self.clients.claim()
    })(),
  )
})
self.addEventListener('fetch', (e) => {
  const r = e.request
  if (r.method !== 'GET' || !r.url.startsWith(self.registration.scope) || r.headers.has('range')) return
  e.respondWith(
    (async () => {
      const cache = await caches.open(version)
      const url = r.mode === 'navigate' ? atScope('index.html') : r.url
      const cached = await cache.match(url)
      if (cached) return cached
      try {
        const res = await fetch(r)
        if (
          res.ok &&
          res.status === 200 &&
          ['image', 'font', 'audio', 'video'].includes(r.destination)
        ) {
          try {
            await cache.put(r, res.clone())
          } catch {
            /* local cache may be full */
          }
        }
        return res
      } catch {
        return new Response('资源尚未缓存', { status: 503 })
      }
    })(),
  )
})

// 美妝消耗日曆 service worker
// - 頁面（navigation）：網路優先，離線時用快取的 index.html
// - /assets/（檔名帶 hash）：快取優先
// - 產品圖片（raw.githubusercontent.com）：先給快取，背景更新
// - api.github.com：完全不攔截，資料一定是最新的
const SHELL = 'shell-v3'
const ASSETS = 'assets-v1'
const IMAGES = 'images-v1'
const BASE = new URL('./', self.location).pathname

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL).then((c) => c.addAll([BASE, BASE + 'manifest.webmanifest', BASE + 'icons/icon-192-v2.png'])),
  )
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  const keep = [SHELL, ASSETS, IMAGES]
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => !keep.includes(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)

  if (url.hostname === 'api.github.com') return

  if (req.mode === 'navigate' && url.origin === self.location.origin) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone()
          caches.open(SHELL).then((c) => c.put(BASE, copy))
          return res
        })
        .catch(() => caches.match(BASE)),
    )
    return
  }

  if (url.origin === self.location.origin && url.pathname.startsWith(BASE + 'assets/')) {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone()
              caches.open(ASSETS).then((c) => c.put(req, copy))
            }
            return res
          }),
      ),
    )
    return
  }

  if (url.hostname === 'raw.githubusercontent.com') {
    event.respondWith(
      caches.open(IMAGES).then((cache) =>
        cache.match(req).then((hit) => {
          const net = fetch(req)
            .then((res) => {
              if (res.ok) cache.put(req, res.clone())
              return res
            })
            .catch(() => hit)
          return hit || net
        }),
      ),
    )
  }
})

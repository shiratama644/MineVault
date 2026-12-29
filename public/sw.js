/* Craft IDE Service Worker — アプリシェル（単一HTML）とフォントをキャッシュしオフライン起動を可能にする */
const VERSION = "mcide-shell-v1"
const SHELL = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
]

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(VERSION)
      .then((cache) => Promise.all(SHELL.map((u) => cache.add(u).catch(() => undefined))))
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

function staleWhileRevalidate(request) {
  return caches.open(VERSION).then((cache) =>
    cache.match(request).then((hit) => {
      const net = fetch(request)
        .then((res) => {
          if (res && (res.ok || res.type === "opaque")) cache.put(request, res.clone())
          return res
        })
        .catch(() => hit)
      return hit || net
    }),
  )
}

self.addEventListener("fetch", (event) => {
  const req = event.request
  if (req.method !== "GET") return
  const url = new URL(req.url)
  if (url.origin !== self.location.origin) {
    // API / CDN はアプリ側（idb TTL キャッシュ）で管理。Webフォントのみ SW でキャッシュする
    if (/fonts\.(googleapis|gstatic)\.com$/.test(url.hostname))
      event.respondWith(staleWhileRevalidate(req))
    return
  }
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone()
          caches.open(VERSION).then((cache) => cache.put("./index.html", copy))
          return res
        })
        .catch(() => caches.match("./index.html").then((r) => r || caches.match("./"))),
    )
    return
  }
  event.respondWith(staleWhileRevalidate(req))
})

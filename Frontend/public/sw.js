const CACHE_NAME = 'snappy-v5'
const RUNTIME_CACHE = 'snappy-runtime-v4'
const SHARE_CACHE = 'snappy-share'
const KEEP = [CACHE_NAME, RUNTIME_CACHE, SHARE_CACHE]
const APP_SHELL = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/icon.svg',
  '/icon-192.png',
  '/icon-512.png'
]

// Heavy on-device engines live on third-party CDNs (OpenCV.js WASM,
// Tesseract.js worker + core + language data). Cache them so the
// multi-megabyte download happens once per device, not per session.
const ENGINE_HOSTS = [
  'docs.opencv.org',
  'cdn.jsdelivr.net',
  'unpkg.com',
  'tessdata.projectnaptha.com',
  'tesseract.projectnaptha.com'
]

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL))
  )
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  // Keep the engine cache across releases; it is tens of megabytes.
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((key) => !KEEP.includes(key)).map((key) => caches.delete(key)))
    )
  )
  self.clients.claim()
})

// Android share sheet: stash the file, then open the app, which picks it up
// (src/lib/sharedFile.ts).
async function receiveShare(request) {
  try {
    const file = (await request.formData()).get('file')
    if (file && typeof file !== 'string') {
      const cache = await caches.open(SHARE_CACHE)
      await cache.put(
        '/shared-file',
        new Response(file, {
          headers: {
            'Content-Type': file.type || 'application/octet-stream',
            'X-File-Name': encodeURIComponent(file.name || 'shared')
          }
        })
      )
    }
  } catch {
    /* open the app anyway */
  }
  return Response.redirect('/', 303)
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  const url = new URL(request.url)

  if (
    request.method === 'POST' &&
    url.origin === self.location.origin &&
    url.pathname === '/share-target'
  ) {
    event.respondWith(receiveShare(request))
    return
  }

  if (request.method !== 'GET') return

  // Cache-first for engine assets on third-party CDNs.
  // IMPORTANT: opaque responses (no-cors) must never be replayed to
  // cors-mode requests, and caching them poisons the cache for the page's
  // streaming fetches — so only non-opaque responses are stored/replayed.
  if (ENGINE_HOSTS.includes(url.hostname)) {
    event.respondWith(
      caches.open(RUNTIME_CACHE).then((cache) =>
        cache.match(request).then((cached) => {
          const usable = cached && cached.type !== 'opaque'
          if (usable) return cached
          return fetch(request).then((response) => {
            if (response && response.ok && response.type !== 'opaque') {
              cache.put(request, response.clone())
            }
            return response
          })
        })
      )
    )
    return
  }

  if (url.origin !== self.location.origin) return

  // API data must always be live, never replayed from cache.
  if (url.pathname.startsWith('/api/')) return

  if (request.mode === 'navigate') {
    // Refresh the stored shell so offline launches match the latest release.
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone()
            caches.open(CACHE_NAME).then((cache) => cache.put('/index.html', copy))
          }
          return response
        })
        .catch(() => caches.match('/index.html'))
    )
    return
  }

  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached
      return fetch(request).then((response) => {
        if (response && response.ok) {
          const copy = response.clone()
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy))
        }
        return response
      })
    })
  )
})

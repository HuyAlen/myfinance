// MyFinance legacy Service Worker v3. Registration remains disabled.
// Cache immutable app assets only. Never cache HTML, API or finance data.
const CACHE = "myfinance-v3";
const OWN_CACHE = /^myfinance-v\d+$/;
const MAX_ENTRIES = 96;
let cacheWrites = Promise.resolve();

self.addEventListener("install", event => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => OWN_CACHE.test(key) && key !== CACHE).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event => {
  const {request} = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin ||
      url.pathname.startsWith("/api/") || url.hostname.includes("supabase.co")) return;

  // Navigation takes precedence over asset classification (including /foo.svg).
  if (request.mode === "navigate") {
    event.respondWith(fetch(request).catch(() => new Response(
      `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Không có kết nối</title>
</head>
<body style="
  font-family:system-ui;
  display:flex;
  align-items:center;
  justify-content:center;
  min-height:100vh;
  margin:0;
  background:#f8fafc;
  color:#0f172a
">
  <div style="text-align:center">
    <p style="font-size:3rem;margin:0">📴</p>
    <h1 style="font-size:1.5rem;font-weight:900;margin:.5rem 0">
      Không có kết nối
    </h1>
    <p style="color:#64748b">
      Vui lòng kiểm tra mạng và thử lại.
    </p>
  </div>
</body>
</html>`,
      {status:503,headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store"}}
    )));
    return;
  }
  // Mutable images/fonts and user-controlled paths use ordinary HTTP caching.
  if (!url.pathname.startsWith("/_next/static/") || request.headers.has("authorization") ||
      request.headers.has("range") || request.cache === "no-store" ||
      request.cache === "reload" || request.cache === "no-cache") return;

  let finishWrite;
  const writing = new Promise(resolve => { finishWrite = resolve; });
  event.waitUntil(writing);
  event.respondWith((async () => {
    try {
      const cache = await caches.open(CACHE);
      const cached = await cache.match(request);
      if (cached) { finishWrite(); return cached; }
      const response = await fetch(request);
      const control = response.headers.get("cache-control") || "";
      if (!response.ok || response.redirected || /private|no-store|no-cache/i.test(control) ||
          response.headers.has("set-cookie") || response.headers.get("vary") === "*") {
        finishWrite(); return response;
      }
      const copy = response.clone();
      // Serialize writes/pruning so concurrent asset requests cannot grow the cache unbounded.
      cacheWrites = cacheWrites.catch(() => {}).then(async () => {
        await cache.put(request, copy);
        const keys = await cache.keys();
        for (const key of keys.slice(0, Math.max(0, keys.length - MAX_ENTRIES))) await cache.delete(key);
      });
      void cacheWrites.then(finishWrite, finishWrite);
      return response;
    } catch {
      finishWrite();
      return fetch(request);
    }
  })());
});

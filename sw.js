// Cache version
const CACHE_NAME = "mazzio-v0.3.0";

// Core files needed to render the app: if these fail, the install fails
const CORE_ASSETS = [
  "./",
  "./index.html",
  "./manifest.json",
  "./css/base.css",
  "./css/components.css",
  "./css/icons.css",
  "./css/views.css",
  "./js/account.js",
  "./js/api.js",
  "./js/app.js",
  "./js/auth.js",
  "./js/cloud.js",
  "./js/compress.js",
  "./js/config.js",
  "./js/http.js",
  "./js/import-link.js",
  "./js/import.js",
  "./js/local.js",
  "./js/recipe/filter.js",
  "./js/recipe/groups.js",
  "./js/recipe/ingredient.js",
  "./js/recipe/markdown.js",
  "./js/recipe/units.js",
  "./js/router.js",
  "./js/session.js",
  "./js/sw-update.js",
  "./js/settings.js",
  "./js/ui.js",
  "./js/views/auth.js",
  "./js/views/detail.js",
  "./js/views/editor.js",
  "./js/views/list.js",
  "./js/views/settings.js",
];

// Images and fonts are best effort, one missing file must not block the update
const EXTRA_ASSETS = [
  "./assets/icons/arrows-clockwise.svg",
  "./assets/icons/book-open-text.svg",
  "./assets/icons/bookmark-simple.svg",
  "./assets/icons/bowl-food.svg",
  "./assets/icons/camera.svg",
  "./assets/icons/caret-left.svg",
  "./assets/icons/check.svg",
  "./assets/icons/clock.svg",
  "./assets/icons/cloud-arrow-up.svg",
  "./assets/icons/dots-three.svg",
  "./assets/icons/eye-slash.svg",
  "./assets/icons/eye.svg",
  "./assets/icons/file-arrow-down.svg",
  "./assets/icons/file-arrow-up.svg",
  "./assets/icons/flag.svg",
  "./assets/icons/fork-knife.svg",
  "./assets/icons/gear.svg",
  "./assets/icons/globe-hemisphere-west.svg",
  "./assets/icons/google-logo.svg",
  "./assets/icons/heart.svg",
  "./assets/icons/house.svg",
  "./assets/icons/image.svg",
  "./assets/icons/link.svg",
  "./assets/icons/list-bullets.svg",
  "./assets/icons/lock-key.svg",
  "./assets/icons/lock-simple.svg",
  "./assets/icons/magnifying-glass.svg",
  "./assets/icons/moon.svg",
  "./assets/icons/note-pencil.svg",
  "./assets/icons/pencil-simple.svg",
  "./assets/icons/plus.svg",
  "./assets/icons/prohibit.svg",
  "./assets/icons/share-network.svg",
  "./assets/icons/sign-out.svg",
  "./assets/icons/squares-four.svg",
  "./assets/icons/star.svg",
  "./assets/icons/sun.svg",
  "./assets/icons/tag.svg",
  "./assets/icons/trash.svg",
  "./assets/icons/user-circle.svg",
  "./assets/icons/users.svg",
  "./assets/icons/x.svg",
  "./assets/opengraph/apple-touch-icon.png",
  "./assets/opengraph/favicon.png",
  "./assets/opengraph/icon-192.png",
  "./assets/opengraph/icon-512.png",
  "./typography/source-serif-4-650.woff2",
];

// Max time to wait for the network before giving up
const NETWORK_TIMEOUT = 6000;

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      // Skip the HTTP cache so a new version never stores old files
      const fresh = (url) => new Request(url, { cache: "reload" });
      await cache.addAll(CORE_ASSETS.map(fresh));
      await Promise.allSettled(EXTRA_ASSETS.map((url) => cache.add(fresh(url))));
    })(),
  );
});

// The page asks the waiting version to take over
self.addEventListener("message", (event) => {
  if (event.data?.type === "SKIP_WAITING") self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)));
      await self.clients.claim();
    })(),
  );
});

// A hanging connection never blocks the app
async function fetchWithTimeout(request) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), NETWORK_TIMEOUT);
  try {
    return await fetch(request, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

// Cache first for this site only, the API and Supabase always go to the network
self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  if (new URL(request.url).origin !== self.location.origin) return;

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(request, { ignoreSearch: true });
      if (cached) return cached;

      try {
        const response = await fetchWithTimeout(request);
        if (response.ok) cache.put(request, response.clone());
        return response;
      } catch {
        // Offline or too slow: page loads fall back to the app shell
        if (request.mode === "navigate") {
          const shell = await cache.match("./index.html");
          if (shell) return shell;
        }
        return Response.error();
      }
    })(),
  );
});

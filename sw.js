// Cache version
const CACHE_NAME = "mazzio-v0.4.0";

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
  "./js/cache.js",
  "./js/cloud.js",
  "./js/compress.js",
  "./js/config.js",
  "./js/http.js",
  "./js/import-link.js",
  "./js/import.js",
  "./js/local.js",
  "./js/recipe/anchor.js",
  "./js/recipe/filter.js",
  "./js/recipe/groups.js",
  "./js/recipe/ingredient.js",
  "./js/recipe/markdown.js",
  "./js/recipe/units.js",
  "./js/pull-refresh.js",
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
  "./assets/egg-fried.svg",
  "./assets/icons/arrow-up-right.svg",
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

// Recipe photos live in the storage of the backend, they are kept after the first view to show up offline
const IMAGE_CACHE = "mazzio-images";
const MAX_IMAGES = 150;
const PHOTO_PATH = "/storage/v1/object/public/recipe-images/";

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
      await Promise.all(keys.filter((key) => key !== CACHE_NAME && key !== IMAGE_CACHE).map((key) => caches.delete(key)));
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

// Photos never change under the same name, so the saved copy always wins
async function photoResponse(request) {
  const cache = await caches.open(IMAGE_CACHE);
  const cached = await cache.match(request.url);
  if (cached) return cached;

  try {
    // Asking with CORS gives a readable response, an opaque one would count for far more space
    const response = await fetch(request.url, { mode: "cors", credentials: "omit" });
    if (response.ok) {
      await cache.put(request.url, response.clone());
      const saved = await cache.keys();
      await Promise.all(saved.slice(0, Math.max(0, saved.length - MAX_IMAGES)).map((old) => cache.delete(old)));
    }
    return response;
  } catch {
    return Response.error();
  }
}

// Cache first for this site and for recipe photos, the API and Supabase data always go to the network
self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.pathname.startsWith(PHOTO_PATH)) {
    event.respondWith(photoResponse(request));
    return;
  }
  if (url.origin !== self.location.origin) return;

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

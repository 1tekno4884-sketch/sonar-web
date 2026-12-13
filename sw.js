// Sonar web service worker — caches the app shell only (HTML, CSS, JS, fonts, icons) so the app opens fast and
// installs as a PWA. It never stores messages, media or API responses: those are on another origin and pass through.
// Bump VERSION on every deploy: the new worker installs in the background and the app shows "A new version is ready".
const VERSION = "sonar-shell-v13";   // v13: home-screen app (pwa.js, family.js, splash, stale-while-revalidate, update prompt)
const SHELL = [
  "./", "index.html", "xmas.js", "style.css", "calls.css", "identity.css", "config.js", "manifest.webmanifest",
  "js/app.js", "js/api.js", "js/dom.js", "js/state.js", "js/settings.js", "js/wallpaper.js", "js/line.js", "js/notify.js",
  "js/layout.js", "js/auth.js", "js/chats.js", "js/messages.js", "js/composer.js", "js/media.js", "js/emoji.js",
  "js/people.js", "js/settingsui.js", "js/calls.js", "js/channels.js", "js/custom.js", "js/u3.js",   // U2-custom, U3-custom
  "js/identity.js", // U2-identity
  "js/u2dev.js",   // U2-dev
  "js/u3map.js", "js/u3social.js",   // U3-social
  "js/landfall.js", "js/landfallcore.js",   // U4-events
  "js/u4report.js",   // U4-fixes
  "js/family.js", "js/pwa.js",   // family mode + home-screen app
  "games.html", "waves/games-web.js", "waves/bridge.js", "waves/index.json",   // U3-games (each game page is cached on first play)
  "fonts/inter.ttf", "icons/icon.svg", "icons/icon-192.png", "icons/icon-512.png", "icons/maskable-512.png",
  "icons/apple-touch-icon.png", "icons/apple-touch-icon-167.png", "icons/apple-touch-icon-152.png",
];

self.addEventListener("install", (e) => {
  // cache: "reload" skips the HTTP cache so a new version never stores yesterday's files
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: "reload" })))).then(() => {
    if (!self.registration.active) return self.skipWaiting();   // first install: take over at once; updates wait for the prompt
  }));
});
self.addEventListener("message", (e) => { if (e.data && e.data.type === "SKIP_WAITING") self.skipWaiting(); });
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith("sonar-shell-") && k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

const timeout = (ms) => new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), ms));
self.addEventListener("fetch", (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin) return;   // API, media, WebSocket: never touched
  if (url.pathname.includes("/stickers/") || url.pathname.includes("/splash/")) return;   // normal HTTP caching
  const put = (res) => { if (res.ok && res.type === "basic") { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); } return res; };
  if (req.mode === "navigate") {
    // pages: network first (3 s), then the cached shell, so the app opens offline
    e.respondWith(Promise.race([fetch(req).then(put), timeout(3000)]).catch(() =>
      caches.match(req, { ignoreSearch: true }).then((r) => r || caches.match("index.html")).then((r) => r || fetch(req))));
    return;
  }
  // shell files: answer from the cache at once and refresh it in the background (stale-while-revalidate)
  e.respondWith(caches.match(req, { ignoreSearch: true }).then((hit) => {
    const net = fetch(req).then(put);
    if (hit) { e.waitUntil(net.catch(() => {})); return hit; }
    return net.catch(() => Response.error());
  }));
});

// notifications shown by the page through the service worker (iOS home-screen apps need this): tap → focus the app
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const target = (e.notification.data && e.notification.data.url) || "./";
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((cs) => {
    for (const c of cs) { if ("focus" in c) { c.postMessage({ type: "open", url: target }); return c.focus(); } }
    return self.clients.openWindow(target);
  }));
});

const CACHE_NAME = "transjap-sistema-v4";
const APP_ORIGIN = "https://sistema-transjap.com.br";
const APP_SHELL = [
  "/",
  "/login",
  "/agenda",
  "/estoque",
  "/manutencao",
  "/manifest.webmanifest",
  "/apple-touch-icon.png",
  "/pwa-icon-192.png",
  "/pwa-icon-512.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key.startsWith("transjap-sistema-") && key !== CACHE_NAME).map((key) => caches.delete(key))),
      ),
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(new Request(request, { cache: "no-cache" })).catch(async () =>
        (await caches.match("/")) || Response.error(),
      ),
    );
    return;
  }

  // Only static files belong in the offline cache; API and server-function
  // responses must always come from the server.
  if (!["script", "style", "image", "font", "manifest"].includes(request.destination)) return;

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      try {
        const response = await fetch(new Request(request, { cache: "no-cache" }));
        if (response.ok && response.type === "basic") {
          await cache.put(request, response.clone());
        }
        return response;
      } catch {
        return (await cache.match(request)) || Response.error();
      }
    })(),
  );
});

self.addEventListener("push", (event) => {
  let payload = {
    title: "Nova tarefa recebida",
    body: "Uma nova tarefa foi enviada para você.",
    url: `${APP_ORIGIN}/agenda`,
    tag: "transjap-task",
  };

  if (event.data) {
    try {
      payload = { ...payload, ...event.data.json() };
    } catch {
      payload.body = event.data.text() || payload.body;
    }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: "/pwa-icon-192.png",
      badge: "/pwa-icon-192.png",
      tag: payload.tag,
      renotify: true,
      data: { url: payload.url || `${APP_ORIGIN}/agenda` },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = event.notification.data?.url || `${APP_ORIGIN}/agenda`;

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
      const current = windows.find((client) => client.url.startsWith(APP_ORIGIN));
      if (current) {
        return current.navigate(targetUrl).then(() => current.focus());
      }
      return self.clients.openWindow(targetUrl);
    }),
  );
});

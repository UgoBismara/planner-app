// Importé par le service worker généré (vite-plugin-pwa, workbox.importScripts) :
// affiche les notifications envoyées par api/notify.js et api/blindtest.js, et ouvre
// l'appli au toucher.
self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : '' };
  }
  event.waitUntil(
    (async () => {
      // replace : les notifications précédentes de ce genre s'effacent (blind test : seule
      // la dernière réponse reste sur l'écran verrouillé, et chacune sonne)
      if (data.replace) {
        try {
          const old = await self.registration.getNotifications();
          old.filter((n) => n.tag?.startsWith(data.replace)).forEach((n) => n.close());
        } catch {
          // getNotifications absent : elles s'empilent
        }
      }
      await self.registration.showNotification(data.title || 'Planner', {
        body: data.body || '',
        icon: '/pwa-192x192.png',
        badge: '/pwa-64x64.png',
        tag: data.tag || data.kind || 'planner',
        data: { url: data.url || '/' },
      });
    })(),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = event.notification.data?.url || '/';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      const open = list.find((c) => 'focus' in c);
      if (open) {
        // L'appli déjà ouverte passe sur l'onglet visé (ex. /?tab=swim)
        open.postMessage({ type: 'open-url', url });
        return open.focus();
      }
      return self.clients.openWindow(url);
    }),
  );
});

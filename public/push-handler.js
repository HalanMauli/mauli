self.addEventListener('push', (event) => {
  event.waitUntil((async () => {
    let route = '';
    try {
      const payload = event.data?.json();
      if (payload?.route === '#/board' || payload?.route === '#/calendar' || payload?.route === '#/shopping') route = payload.route;
    } catch { /* A generic notification is safe if a payload is malformed. */ }
    const path = new URL(`./${route}`, self.registration.scope).href;
    await self.registration.showNotification('Mauli', {
      body: 'Máš nové upozornenie. Otvor aplikáciu Mauli.',
      icon: new URL('icons/mauli-192.png', self.registration.scope).href,
      badge: new URL('icons/mauli-192.png', self.registration.scope).href,
      tag: 'mauli-family-update',
      data: { url: path },
    });
  })());
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = event.notification.data?.url || new URL('./#/', self.registration.scope).href;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of windows) {
      if (new URL(client.url).origin === self.location.origin) {
        await client.navigate(target);
        return client.focus();
      }
    }
    return self.clients.openWindow(target);
  })());
});


// Standalone app launches use the browser's normal navigation. The worker only handles push.
self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    await self.registration.navigationPreload?.disable().catch(() => {});
    await self.clients.claim();
  })());
});

self.addEventListener('push', (event) => {
  let message;
  try {
    message = event.data?.json();
  } catch {
    return;
  }
  if (typeof message?.title !== 'string' || typeof message?.message !== 'string') {
    return;
  }
  event.waitUntil(self.registration.showNotification(message.title, {
    body: message.message,
    icon: '/icons/android-chrome-192x192.png',
    data: { url: message.data?.url },
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil((async () => {
    const target = new URL('/balances', self.location.origin);
    const value = event.notification.data?.url;
    if (typeof value === 'string' && URL.canParse(value, self.location.origin)) {
      const url = new URL(value, self.location.origin);
      if (url.origin === self.location.origin) {
        target.pathname = url.pathname;
        target.search = url.search;
        target.hash = url.hash;
      }
    }
    const windows = await self.clients.matchAll({ type: 'window' });
    const current = windows.find((client) => client.focused) ?? windows[0];
    if (current) {
      await current.focus();
      await current.navigate(target.href);
    } else {
      await self.clients.openWindow(target.href);
    }
  })());
});

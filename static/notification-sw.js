self.addEventListener('notificationclick', event => {
  event.notification.close();
  const targetUrl = new URL('../index.html?view=notifications', self.location.href).href;
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async clients => {
    const appClient = clients.find(client => new URL(client.url).origin === self.location.origin);
    if (appClient) {
      await appClient.navigate(targetUrl);
      return appClient.focus();
    }
    return self.clients.openWindow(targetUrl);
  }));
});

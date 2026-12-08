/* ZeeT push notifications (imported by the generated service worker) */
self.addEventListener('push', (event) => {
  let d = {}
  try {
    d = event.data ? event.data.json() : {}
  } catch (e) {
    d = { title: 'ZeeT', body: event.data ? event.data.text() : '' }
  }
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      // the app is open and on screen: it already shows its own toast
      if (list.some((c) => c.visibilityState === 'visible')) return
      return self.registration.showNotification(d.title || 'ZeeT', {
        body: d.body || '',
        icon: '/icon-192.png',
        badge: '/icon-192.png',
        tag: d.tag || 'zeet',
        renotify: true,
        requireInteraction: d.kind === 'call',
        vibrate: d.kind === 'call' ? [300, 150, 300, 150, 300] : [80, 40, 80],
        data: { url: d.url || '/' }
      })
    })
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = (event.notification.data && event.notification.data.url) || '/'
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if ('focus' in c) {
          c.postMessage({ type: 'zeet-open', url })
          return c.focus()
        }
      }
      return self.clients.openWindow(url)
    })
  )
})

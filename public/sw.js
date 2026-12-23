// Novera service worker — yalnızca bildirimler.
// Bilinçli olarak hiçbir sayfa/veri önbelleğe alınmaz: özel veriler cihazda kalıcı kopya bırakmaz.

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

// Tek bir görev ya da etkinliğe ait bildirimin etiketi: "task:<uuid>…", "event:<uuid>…" (birleşik bildirimler "group:" ile başlar)
const RECORD = /^(?:task|event):[0-9a-f-]{36}/;
// iPhone web bildirimlerinde düğme yok: orada dokununca uygulamada tek dokunuşluk onay açılır
const HAS_ACTIONS = Number(self.Notification?.maxActions) > 0;

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: "Novera", body: event.data ? event.data.text() : "" };
  }
  const title = typeof data.title === "string" ? data.title : "Novera";
  const record = typeof data.tag === "string" && RECORD.test(data.tag);
  event.waitUntil(
    self.registration.showNotification(title, {
      body: typeof data.body === "string" ? data.body : "",
      tag: typeof data.tag === "string" ? data.tag : undefined,
      icon: "/icons/icon-192.png",
      badge: "/icons/badge-96.png",
      ...(record && HAS_ACTIONS && { actions: [{ action: "done", title: "Tamamlandı" }] }),
      data: { url: typeof data.url === "string" && data.url.startsWith("/") ? data.url : "/" },
    }),
  );
});

/** Kaydı uygulamayı açmadan tamamlar; aynı kaydın bekleyen diğer bildirimlerini de kaldırır. */
async function markDone(tag) {
  const confirmUrl = `/?tamam=${encodeURIComponent(tag)}`;
  try {
    const res = await fetch("/api/notifications/done", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ target: tag }),
    });
    if (!res.ok) throw new Error(String(res.status));
    const record = RECORD.exec(tag)[0];
    for (const n of await self.registration.getNotifications()) if (n.tag.startsWith(record)) n.close();
  } catch {
    // Sessizce kaybolmasın: çevrimdışı ya da oturum kapalı
    await self.registration.showNotification("Tamamlandı olarak kaydedilemedi", {
      body: "Uygulamada tamamlamak için dokun.",
      tag: `failed:${tag}`,
      icon: "/icons/icon-192.png",
      badge: "/icons/badge-96.png",
      data: { url: confirmUrl },
    });
  }
}

self.addEventListener("notificationclick", (event) => {
  const { tag, data } = event.notification;
  event.notification.close();
  if (event.action === "done") {
    event.waitUntil(markDone(tag));
    return;
  }
  const path = !HAS_ACTIONS && RECORD.test(tag) ? `/?tamam=${encodeURIComponent(tag)}` : data?.url || "/";
  const url = new URL(path, self.location.origin).href;
  event.waitUntil(
    (async () => {
      const list = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const client = list.find((c) => c.url.startsWith(self.location.origin + "/"));
      if (client) {
        try {
          // Önce odakla (kullanıcı hareketi süresi dolmadan), sonra derin bağlantıya git
          await client.focus();
          if (client.url !== url) await client.navigate(url);
          return;
        } catch {
          // Denetlenmeyen pencere yönlendirilemez: yeni pencere aç
        }
      }
      await self.clients.openWindow(url);
    })(),
  );
});

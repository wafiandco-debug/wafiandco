// Shows a notification when a task is assigned to you. It handles notifications
// only: no page or data is cached or intercepted.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

const windows = () => self.clients.matchAll({ type: "window", includeUncontrolled: true });

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data.json();
  } catch {
    // A push without readable content still has to show something.
  }
  event.waitUntil(
    (async () => {
      await self.registration.showNotification(data.title || "WAFI & CO. Tasks", {
        body: data.body || "",
        icon: "/icon.png",
        tag: data.tag,
        renotify: Boolean(data.tag),
        data: { url: data.url || "/staff/tasks" },
      });
      // An open staff tab shows its own pop-up straight away.
      for (const client of await windows()) client.postMessage({ type: "assigned" });
    })()
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || "/staff/tasks", self.location.origin).href;
  event.waitUntil(
    (async () => {
      const open = (await windows()).find((w) => new URL(w.url).pathname.startsWith("/staff"));
      if (open) {
        try {
          await open.focus();
          await open.navigate(url);
          return;
        } catch {
          // Fall through to a new window.
        }
      }
      await self.clients.openWindow(url);
    })()
  );
});

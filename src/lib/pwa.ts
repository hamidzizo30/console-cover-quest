/** Manifest-only installability: remove older app-shell workers without registering a new one. */
export function registerPwa(): void {
  if (typeof window === "undefined" || typeof navigator === "undefined") return;
  if (!("serviceWorker" in navigator)) return;
  void navigator.serviceWorker.getRegistrations().then((registrations) => {
    for (const registration of registrations) {
      const scriptUrl = registration.active?.scriptURL ?? registration.waiting?.scriptURL ?? registration.installing?.scriptURL;
      if (scriptUrl && new URL(scriptUrl).pathname === "/sw.js") void registration.unregister();
    }
  });
}

/** Registers the production service worker. Dev mode is intentionally excluded so HMR is never cached. */
export function registerPwa(): void {
  if (typeof window === "undefined" || typeof navigator === "undefined") return;
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
  window.addEventListener(
    "load",
    () => {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch((error: unknown) => {
        console.warn("[Game Shelf] Service worker registration failed", error);
      });
    },
    { once: true },
  );
}

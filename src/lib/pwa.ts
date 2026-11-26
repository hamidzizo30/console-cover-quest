import { BASE_PATH, publicUrl } from "./base";

/** Registers the production service worker. Dev mode is intentionally excluded so HMR is never cached. */
export function registerPwa(): void {
  if (typeof window === "undefined" || typeof navigator === "undefined") return;
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
  window.addEventListener(
    "load",
    () => {
      navigator.serviceWorker
        .register(publicUrl("sw.js"), { scope: BASE_PATH })
        .catch((error: unknown) => {
          console.warn("[Game Shelf] Service worker registration failed", error);
        });
    },
    { once: true },
  );
}

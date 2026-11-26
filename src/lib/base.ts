/**
 * URL helpers that keep the app portable between a root deployment (Vercel,
 * Lovable, the dev server) and a GitHub Pages project subpath.
 *
 * Vite replaces BASE_URL at build time. It is "/" for normal builds and
 * "/console-cover-quest/" for the static Pages build.
 */
const configuredBase = import.meta.env.BASE_URL || "/";
export const BASE_PATH = configuredBase.endsWith("/") ? configuredBase : `${configuredBase}/`;

export function isStaticPages(): boolean {
  return BASE_PATH !== "/";
}

/** Build an absolute path below the deployed base path. */
export function publicUrl(path = ""): string {
  return `${BASE_PATH}${path.replace(/^\/+/, "")}`;
}

/** Build the public path used inside a hash-history URL on GitHub Pages. */
export function hashRoute(path: string): string {
  const cleanPath = path.startsWith("/") ? path : `/${path}`;
  return `${BASE_PATH.replace(/\/$/, "")}${cleanPath}`;
}

/**
 * Read a query parameter from either the real query string or the query
 * embedded in a hash-history URL such as `#/console-cover-quest/c/id?share=…`.
 */
export function browserQueryParam(name: string): string | null {
  if (typeof window === "undefined") return null;
  const direct = new URLSearchParams(window.location.search).get(name);
  if (direct !== null) return direct;

  const hash = window.location.hash.replace(/^#/, "");
  const queryIndex = hash.indexOf("?");
  if (queryIndex < 0) return null;
  const query = hash.slice(queryIndex + 1).split("#")[0] ?? "";
  return new URLSearchParams(query).get(name);
}

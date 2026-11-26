import { QueryClient } from "@tanstack/react-query";
import { createHashHistory, createRouter } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";
import { isStaticPages } from "./lib/base";

export const getRouter = () => {
  // One client per request: a module-level QueryClient leaks cached data between SSR requests.
  const queryClient = new QueryClient();
  // GitHub Pages has no server rewrite rules. Hash history keeps deep links and
  // QR catalog links working from the static index.html shell.
  const hashHistory =
    isStaticPages() && typeof window !== "undefined" ? { history: createHashHistory() } : {};

  const router = createRouter({
    ...hashHistory,
    routeTree,
    context: { queryClient },
    scrollRestoration: true,
    // Lets Query own freshness; set caching defaults on the QueryClient, not the router.
    defaultPreloadStaleTime: 0,
  });

  return router;
};

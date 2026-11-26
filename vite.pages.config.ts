import { defineConfig } from "@lovable.dev/vite-tanstack-config";

// Static GitHub Pages build. TanStack Start's SPA shell prerenders a single
// index.html; the browser app then uses hash history so deep links work on a
// static host without server rewrites.
export default defineConfig({
  nitro: false,
  vite: {
    base: "/console-cover-quest/",
    build: {
      outDir: ".pages-build",
      emptyOutDir: true,
    },
    server: {
      allowedHosts: true,
    },
  },
  tanstackStart: {
    server: { entry: "server" },
    router: { basepath: "/console-cover-quest/" },
    spa: {
      enabled: true,
      maskPath: "/",
      prerender: {
        outputPath: "/index",
        crawlLinks: false,
        retryCount: 0,
      },
    },
  },
});

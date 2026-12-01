import { createFileRoute, notFound, redirect } from "@tanstack/react-router";

import { getConsole } from "@/lib/consoles";

// Legacy direct-console links are no longer public catalogs. QR links use /c/$catalogId,
// where the admin's hidden-game rules are applied before any game is shown.
export const Route = createFileRoute("/console/$id")({
  loader: ({ params }) => {
    if (!getConsole(params.id)) throw notFound();
    throw redirect({ to: "/" });
  },
  head: () => ({
    meta: [
      { title: "Game Shelf — use your QR catalog" },
      { name: "description", content: "Open the shared catalog link supplied by your admin." },
      { name: "robots", content: "noindex,nofollow" },
      { property: "og:title", content: "Game Shelf — use your QR catalog" },
      { property: "og:description", content: "Open the shared catalog link supplied by your admin." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => null,
});

import { createFileRoute, Link } from "@tanstack/react-router";
import { ChevronRight, Folder } from "lucide-react";
import { CONSOLES } from "@/lib/consoles";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Game Shelf — Pick a Console" },
      { name: "description", content: "Choose PS5, PS4, PS3, PS2 or Xbox 360 and browse every game with cover, year, genre and age rating." },
      { property: "og:title", content: "Game Shelf — Pick a Console" },
      { property: "og:description", content: "Browse console game libraries with clear covers and filters." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

function Index() {
  return (
    <main className="mx-auto min-h-screen max-w-xl px-5 pb-10 pt-10">
      <p className="text-sm font-medium text-primary">Game Shelf</p>
      <h1 className="mt-1 text-3xl font-bold">Your console libraries</h1>
      <p className="mt-2 text-muted-foreground">Open a folder to browse its games.</p>
      <ul className="mt-8 space-y-3">
        {CONSOLES.map((c) => {
          const inner = (
            <div className="flex items-center gap-4 rounded-2xl border bg-card p-4 shadow-sm transition active:scale-[0.99]">
              <span className="grid size-12 place-items-center rounded-xl bg-brand-soft text-primary">
                <Folder className="size-6" />
              </span>
              <div className="flex-1">
                <p className="font-display text-lg font-semibold">{c.name}</p>
                <p className="text-sm text-muted-foreground">{c.ready ? "Open library" : "Coming soon"}</p>
              </div>
              {c.ready && <ChevronRight className="size-5 text-muted-foreground" />}
            </div>
          );
          return (
            <li key={c.id} className={c.ready ? "" : "opacity-50"}>
              {c.ready ? <Link to="/console/$id" params={{ id: c.id }}>{inner}</Link> : inner}
            </li>
          );
        })}
      </ul>
    </main>
  );
}

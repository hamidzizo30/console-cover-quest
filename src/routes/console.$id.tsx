import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { ArrowLeft, Search, Star, X } from "lucide-react";
import { CONSOLES, coverUrl, filterGames, type Filters, type Game } from "@/lib/consoles";

export const Route = createFileRoute("/console/$id")({
  loader: ({ params }) => {
    const c = CONSOLES.find((x) => x.id === params.id);
    if (!c) throw notFound();
    return { name: c.name, ready: c.ready };
  },
  head: ({ loaderData }) => ({
    meta: [
      { title: `${loaderData?.name ?? "Console"} Games — Game Shelf` },
      { name: "description", content: `Browse every ${loaderData?.name ?? ""} game with cover, release year, genre and age rating.` },
      { property: "og:title", content: `${loaderData?.name ?? "Console"} Games — Game Shelf` },
      { property: "og:description", content: `Filter ${loaderData?.name ?? ""} games by genre, age and year.` },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ConsolePage,
});

const AGES = [3, 7, 12, 16, 18];
const PAGE = 48;

function ConsolePage() {
  const { id } = Route.useParams();
  const { name, ready } = Route.useLoaderData();
  const { data, isLoading } = useQuery({
    queryKey: ["games", id],
    queryFn: async (): Promise<Game[]> => (await fetch(`/data/${id}.json`)).json(),
    enabled: ready,
    staleTime: Infinity,
  });
  const [f, setF] = useState<Filters>({ q: "", genre: null, maxAge: null, sort: "az" });
  const [limit, setLimit] = useState(PAGE);
  const [open, setOpen] = useState<Game | null>(null);
  const games = data ?? [];
  const genres = useMemo(() => {
    const m = new Map<string, number>();
    games.forEach((g) => g.genres?.forEach((x) => m.set(x, (m.get(x) ?? 0) + 1)));
    return [...m.entries()].sort((a, b) => b[1] - a[1]).map(([g]) => g);
  }, [games]);
  const list = useMemo(() => filterGames(games, f), [games, f]);
  const set = (p: Partial<Filters>) => { setF({ ...f, ...p }); setLimit(PAGE); };

  return (
    <main className="mx-auto min-h-screen max-w-3xl pb-10">
      <header className="sticky top-0 z-10 border-b bg-background/90 px-4 pb-3 pt-4 backdrop-blur">
        <div className="flex items-center gap-3">
          <Link to="/" aria-label="Back" className="grid size-9 place-items-center rounded-full bg-secondary">
            <ArrowLeft className="size-5" />
          </Link>
          <div className="flex-1">
            <h1 className="text-xl font-bold leading-tight">{name}</h1>
            <p className="text-xs text-muted-foreground">{isLoading ? "Loading…" : `${list.length.toLocaleString()} of ${games.length.toLocaleString()} games`}</p>
          </div>
          <select aria-label="Sort" value={f.sort} onChange={(e) => set({ sort: e.target.value as Filters["sort"] })}
            className="rounded-full border bg-card px-3 py-1.5 text-sm">
            <option value="az">A–Z</option><option value="newest">Newest</option>
            <option value="oldest">Oldest</option><option value="rating">Top rated</option>
          </select>
        </div>
        <label className="mt-3 flex items-center gap-2 rounded-full border bg-card px-4 py-2.5">
          <Search className="size-4 text-muted-foreground" />
          <input value={f.q} onChange={(e) => set({ q: e.target.value })} placeholder="Search games"
            className="w-full bg-transparent text-base outline-none" />
        </label>
        <div className="no-scrollbar -mx-4 mt-3 flex gap-2 overflow-x-auto px-4">
          <Chip on={f.maxAge == null} onClick={() => set({ maxAge: null })}>All ages</Chip>
          {AGES.map((a) => <Chip key={a} on={f.maxAge === a} onClick={() => set({ maxAge: a })}>{a}+ max</Chip>)}
        </div>
        <div className="no-scrollbar -mx-4 mt-2 flex gap-2 overflow-x-auto px-4">
          <Chip on={!f.genre} onClick={() => set({ genre: null })}>All genres</Chip>
          {genres.map((g) => <Chip key={g} on={f.genre === g} onClick={() => set({ genre: g })}>{g}</Chip>)}
        </div>
      </header>

      {!ready ? (
        <p className="p-10 text-center text-muted-foreground">This library is coming soon.</p>
      ) : (
        <>
          <ul className="grid grid-cols-3 gap-3 p-4 sm:grid-cols-4 md:grid-cols-5">
            {list.slice(0, limit).map((g) => (
              <li key={g.title}>
                <button onClick={() => setOpen(g)} className="w-full text-left">
                  <Cover g={g} />
                  <p className="mt-1.5 line-clamp-2 text-xs font-medium leading-snug">{g.title}</p>
                  <p className="text-[11px] text-muted-foreground">{[g.year, g.genres?.[0]].filter(Boolean).join(" · ")}</p>
                </button>
              </li>
            ))}
          </ul>
          {limit < list.length && (
            <div className="px-4">
              <button onClick={() => setLimit(limit + PAGE * 2)} className="w-full rounded-full bg-primary py-3 font-medium text-primary-foreground">
                Show more
              </button>
            </div>
          )}
        </>
      )}

      {open && (
        <div className="fixed inset-0 z-20 flex items-end bg-foreground/40 sm:items-center sm:justify-center" onClick={() => setOpen(null)}>
          <div onClick={(e) => e.stopPropagation()} className="max-h-[85vh] w-full overflow-y-auto rounded-t-3xl bg-card p-5 sm:max-w-md sm:rounded-3xl">
            <div className="flex gap-4">
              <div className="w-28 shrink-0"><Cover g={open} big /></div>
              <div className="min-w-0 flex-1">
                <div className="flex items-start justify-between gap-2">
                  <h2 className="text-lg font-bold leading-tight">{open.title}</h2>
                  <button aria-label="Close" onClick={() => setOpen(null)}><X className="size-5" /></button>
                </div>
                <dl className="mt-3 space-y-1 text-sm">
                  <Row k="Released" v={open.year} />
                  <Row k="Age" v={open.age != null ? `${open.age}+` : undefined} />
                  <Row k="Rating" v={open.rating != null ? <span className="inline-flex items-center gap-1"><Star className="size-3.5 fill-current text-primary" />{open.rating}/100</span> : undefined} />
                </dl>
              </div>
            </div>
            {!!open.genres?.length && (
              <div className="mt-4 flex flex-wrap gap-1.5">
                {open.genres.map((g) => <span key={g} className="rounded-full bg-accent px-2.5 py-1 text-xs text-accent-foreground">{g}</span>)}
              </div>
            )}
            {open.summary && <p className="mt-4 text-sm leading-relaxed text-muted-foreground">{open.summary}</p>}
          </div>
        </div>
      )}
    </main>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick} className={`shrink-0 rounded-full border px-3 py-1.5 text-sm transition ${on ? "border-primary bg-primary text-primary-foreground" : "bg-card text-foreground"}`}>
      {children}
    </button>
  );
}

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return <div className="flex gap-2"><dt className="w-20 text-muted-foreground">{k}</dt><dd className="font-medium">{v ?? "—"}</dd></div>;
}

function Cover({ g, big }: { g: Game; big?: boolean }) {
  return (
    <div className="aspect-[3/4] overflow-hidden rounded-xl bg-muted shadow-sm">
      {g.cover ? (
        <img src={coverUrl(g.cover, big ? "t_cover_big_2x" : "t_cover_big")} alt={g.title} loading="lazy" decoding="async" className="size-full object-cover" />
      ) : (
        <div className="grid size-full place-items-center bg-brand-soft p-2 text-center text-xs font-semibold text-accent-foreground">{g.title}</div>
      )}
    </div>
  );
}

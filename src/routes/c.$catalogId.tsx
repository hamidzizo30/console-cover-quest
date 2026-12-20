import { createFileRoute } from "@tanstack/react-router";
import { QRCodeCanvas } from "qrcode.react";
import {
  ArrowLeft,
  Check,
  Copy,
  Download,
  Gamepad2,
  MessageCircle,
  Plus,
  QrCode,
  Search,
  ShieldCheck,
  ShoppingCart,
  Smartphone,
  Star,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";

import {
  BrandLockup,
  CartBar,
  Chip,
  ConsoleFolderCard,
  EmptyState,
  Field,
  GameCover,
  inputClass,
  LoadingScreen,
  Modal,
  StatusBanner,
} from "@/components/game-shelf";
import {
  availableGames,
  CONSOLES,
  CONSOLE_IDS,
  filterGames,
  formatDateTime,
  formatSize,
  totalSize,
  totalTransferMinutes,
  formatTransferTime,
  getConsole,
  isConsoleId,
  type ConsoleId,
  type Filters,
  type Game,
} from "@/lib/consoles";
import {
  emptyHiddenMap,
  hiddenMapFromExclusions,
  loadAllGames,
  type HiddenMap,
} from "@/lib/game-data";
import { newLocalRequest } from "@/lib/local-data";
import { applyCatalogValues, formatPrice, parseOverrides, reconcileCart, totalPrice, type GameOverride } from '@/lib/game-values';
import { encodeRequestQr } from "@/lib/request-qr";
import { hiddenMapFromShare, parseShareParam } from "@/lib/share";
import type { AdminRequest, CartItem, RequestItem } from "@/lib/types";
import { friendlyError, isValidCustomerName, isValidCustomerPhone, isUuid } from "@/lib/validation";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/c/$catalogId")({
  head: () => ({
    meta: [
      { title: "Game Shelf — Choose a Console" },
      {
        name: "description",
        content:
          "Browse the available console games, add the ones you want, and send your request.",
      },
      { property: "og:title", content: "Game Shelf — Choose a Console" },
      {
        property: "og:description",
        content: "Open a console folder and request the games you want.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: SharedCatalogPage,
});

type CatalogState = {
  id: string;
  title: string;
  ownerName: string;
  contact: string;
  mode: "cloud" | "local";
  ownerId?: string;
};

type SuccessState = {
  request: AdminRequest;
  smsHref: string | null;
  warning: string | null;
  cloudDelivered: boolean;
  qrValue: string;
};

const PAGE = 48;
const defaultFilters: Filters = { q: "", genre: null, maxAge: null, sort: "rating" };

async function fetchPublicCatalog(catalogId: string): Promise<{
  id: string;
  title: string;
  owner_id: string;
  exclusions: Array<{ consoleId: ConsoleId; gameKey: string }>;
  overrides: GameOverride[];
} | null> {
  const { data, error } = await supabase.rpc("get_public_catalog", { p_catalog_id: catalogId });
  if (error) throw new Error("Could not load the available games");
  if (!data || typeof data !== "object" || Array.isArray(data)) return null;
  const record = data as Record<string, unknown>;
  const rows = Array.isArray(record["exclusions"]) ? record["exclusions"] : [];
  const exclusions: Array<{ consoleId: ConsoleId; gameKey: string }> = [];
  for (const row of rows as Array<Record<string, unknown>>) {
    const consoleId = typeof row["console_id"] === "string" ? row["console_id"] : "";
    const gameKey = typeof row["game_key"] === "string" ? row["game_key"] : "";
    if (isConsoleId(consoleId) && gameKey) exclusions.push({ consoleId, gameKey });
  }
  return {
    id: String(record["id"] ?? ""),
    title: typeof record["title"] === "string" ? record["title"] : "",
    owner_id: String(record["owner_id"] ?? ""),
    exclusions,
    overrides: parseOverrides(record['overrides']),
  };
}

function readCart(key: string): CartItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(key);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    const items: CartItem[] = [];
    for (const value of parsed) {
      if (typeof value !== "object" || value === null) continue;
      const row = value as Record<string, unknown>;
      const consoleId = typeof row["consoleId"] === "string" ? row["consoleId"] : "";
      const title = typeof row["title"] === "string" ? row["title"] : "";
      if (!isConsoleId(consoleId) || !title) continue;
      const item: CartItem = { consoleId, title };
      if (typeof row["cover"] === "string" && row["cover"]) item.cover = row["cover"];
      if (typeof row["year"] === "number" && Number.isFinite(row["year"])) item.year = row["year"];
      if (typeof row["size"] === "number" && Number.isFinite(row["size"])) item.size = row["size"];
      items.push(item);
    }
    return items.slice(0, 50);
  } catch {
    return [];
  }
}

function requestMessage(request: AdminRequest, catalog: CatalogState): string {
  const lines = [
    `Game Shelf request — ${formatDateTime(request.createdAt)}`,
    `Catalog: ${catalog.title}`,
    `Name: ${request.customerName}`,
    `Phone: ${request.customerPhone}`,
    `Games (${request.items.length}):`,
    ...request.items.map(
      (item) => `- ${getConsole(item.consoleId)?.name ?? item.consoleId}: ${item.gameTitle}`,
    ),
  ];
  return lines.join("\n");
}

function smsLink(contact: string, message: string): string {
  const phone = contact.trim().replace(/[^\d+]/g, "");
  return `sms:${phone}?body=${encodeURIComponent(message)}`;
}

function SharedCatalogPage() {
  const { catalogId } = Route.useParams();
  const cartKey = `ccq:cart:v2:${catalogId}`;
  const [catalog, setCatalog] = useState<CatalogState | null>(null);
  const [gamesByConsole, setGamesByConsole] = useState<Record<ConsoleId, Game[]> | null>(null);
  const [hidden, setHidden] = useState<HiddenMap>(() => emptyHiddenMap());
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [view, setView] = useState<"folders" | "games" | "success">("folders");
  const [selectedConsole, setSelectedConsole] = useState<ConsoleId | null>(null);
  const [filters, setFilters] = useState<Filters>(defaultFilters);
  const [limit, setLimit] = useState(PAGE);
  const [openGame, setOpenGame] = useState<Game | null>(null);

  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartLoaded, setCartLoaded] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [success, setSuccess] = useState<SuccessState | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    setCart(readCart(cartKey));
    setCartLoaded(true);
  }, [cartKey]);

  useEffect(() => {
    if (!cartLoaded || typeof window === "undefined") return;
    try {
      window.localStorage.setItem(cartKey, JSON.stringify(cart));
    } catch {
      // Cart still works in memory.
    }
  }, [cart, cartKey, cartLoaded]);

  useEffect(() => {
    let alive = true;
    const initialize = async () => {
      setLoading(true);
      setLoadError(null);
      try {
        const games = await loadAllGames();
        if (!alive) return;
        setGamesByConsole(games);
        const shareParam = new URLSearchParams(window.location.search).get("share");
        if (shareParam) {
          const payload = parseShareParam(shareParam);
          if (payload.c !== catalogId)
            throw new Error("This QR link is incomplete. Ask the admin for a fresh QR code.");
          setCatalog({
            id: payload.c,
            title: payload.t || "Game Shelf",
            ownerName: payload.o || "Admin",
            contact: payload.p || "",
            mode: "local",
          });
          setHidden(hiddenMapFromShare(payload, games));
          setGamesByConsole(applyCatalogValues(games, parseOverrides(payload.overrides)));
        } else if (isUuid(catalogId)) {
          const data = await fetchPublicCatalog(catalogId);
          if (!data) throw new Error("This catalog link is no longer available");
          const exclusions = data.exclusions;
          if (!alive) return;
          setCatalog({
            id: data.id,
            title: data.title || "Game Shelf",
            ownerName: "Admin",
            contact: "",
            mode: "cloud",
            ownerId: data.owner_id,
          });
          setHidden(hiddenMapFromExclusions(exclusions));
          setGamesByConsole(applyCatalogValues(games, data.overrides));
        } else {
          throw new Error("This QR link is incomplete. Ask the admin for a fresh QR code.");
        }
      } catch (cause) {
        if (alive)
          setLoadError(
            friendlyError(
              cause,
              "This catalog could not be opened. Ask the admin for a fresh QR code.",
            ),
          );
      } finally {
        if (alive) setLoading(false);
      }
    };
    void initialize();
    return () => {
      alive = false;
    };
  }, [catalogId]);

  useEffect(() => {
    if (!gamesByConsole || !cartLoaded || loading) return;
    setCart(current => reconcileCart(current, gamesByConsole, hidden));
  }, [gamesByConsole, cartLoaded, loading, hidden]);

  const folderStats = useMemo(() => {
    const out = {} as Record<ConsoleId, { available: number; hidden: number; total: number }>;
    for (const consoleId of CONSOLE_IDS) {
      const games = gamesByConsole?.[consoleId] ?? [];
      const titles = new Set(games.map((game) => game.title));
      const hiddenCount = [...hidden[consoleId]].filter((title) => titles.has(title)).length;
      out[consoleId] = {
        available: games.length - hiddenCount,
        hidden: hiddenCount,
        total: games.length,
      };
    }
    return out;
  }, [gamesByConsole, hidden]);

  const activeGames = useMemo(() => {
    if (!selectedConsole || !gamesByConsole) return [];
    return availableGames(gamesByConsole[selectedConsole] ?? [], hidden[selectedConsole]);
  }, [selectedConsole, gamesByConsole, hidden]);

  const genres = useMemo(() => {
    const counts = new Map<string, number>();
    activeGames.forEach((game) =>
      game.genres?.forEach((genre) => counts.set(genre, (counts.get(genre) ?? 0) + 1)),
    );
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([genre]) => genre);
  }, [activeGames]);

  const filteredGames = useMemo(() => filterGames(activeGames, filters), [activeGames, filters]);
  const cartKeys = useMemo(
    () => new Set(cart.map((item) => `${item.consoleId}:${item.title}`)),
    [cart],
  );

  function updateFilters(patch: Partial<Filters>) {
    setFilters((current) => ({ ...current, ...patch }));
    setLimit(PAGE);
  }

  function openConsole(consoleId: ConsoleId) {
    setSelectedConsole(consoleId);
    setFilters(defaultFilters);
    setLimit(PAGE);
    setView("games");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function goToFolders() {
    setSelectedConsole(null);
    setOpenGame(null);
    setView("folders");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function toggleCart(game: Game) {
    if (!selectedConsole) return;
    const key = `${selectedConsole}:${game.title}`;
    setSubmitError(null);
    setCart((current) => {
      if (current.some((item) => `${item.consoleId}:${item.title}` === key)) {
        return current.filter((item) => `${item.consoleId}:${item.title}` !== key);
      }
      if (current.length >= 50) {
        setNotice("You can request up to 50 games at a time.");
        return current;
      }
      const item: CartItem = { consoleId: selectedConsole, title: game.title };
      if (game.cover) item.cover = game.cover;
      if (game.year) item.year = game.year;
      if (game.size) item.size = game.size;
      if (game.price != null) item.price = game.price;
      return [...current, item];
    });
  }

  async function submitRequest() {
    if (!catalog) return;
    setSubmitError(null);
    if (cart.length === 0) {
      setSubmitError("Select at least one game first.");
      return;
    }
    if (!isValidCustomerName(customerName)) {
      setSubmitError("Enter a name between 2 and 100 characters.");
      return;
    }
    if (!isValidCustomerPhone(customerPhone)) {
      setSubmitError("Enter a phone number of exactly 10 digits.");
      return;
    }
    const items: RequestItem[] = cart.map((item) => ({
      consoleId: item.consoleId,
      gameTitle: item.title,
      cover: item.cover ?? null,
      year: item.year ?? null,
    }));
    const request = newLocalRequest({ customerName, customerPhone, items });
    const message = requestMessage(request, catalog);
    setSubmitting(true);
    try {
      const qrValue = encodeRequestQr(request, catalog.id);
      setSuccess({
        request,
        qrValue,
        smsHref: catalog.contact ? smsLink(catalog.contact, message) : null,
        warning: null,
        cloudDelivered: false,
      });
      setCart([]);
      setCheckoutOpen(false);
      setCustomerName("");
      setCustomerPhone("");
      setView("success");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (cause) {
      setSubmitError(friendlyError(cause, "Could not create the request QR code."));
    } finally {
      setSubmitting(false);
    }
  }

  async function shareRequest() {
    if (!success || !catalog) return;
    const text = requestMessage(success.request, catalog);
    try {
      if (navigator.share) {
        await navigator.share({ title: "Game Shelf request", text });
        setNotice("Request shared.");
      } else if (navigator.clipboard) {
        await navigator.clipboard.writeText(text);
        setNotice("Request copied. Paste it into a message to the admin.");
      } else {
        setNotice("Copy the request details from the summary and send them to the admin.");
      }
    } catch {
      // The user may cancel the native share sheet.
    }
  }

  if (loading) return <LoadingScreen label="Opening the shared game shelf…" />;
  if (loadError || !catalog || !gamesByConsole) {
    return (
      <main className="grid min-h-screen place-items-center bg-background px-5">
        <div className="w-full max-w-md rounded-3xl border bg-card p-7 text-center shadow-sm">
          <BrandLockup />
          <div className="mx-auto mt-6 grid size-14 place-items-center rounded-2xl bg-brand-soft text-primary">
            <ShieldCheck className="size-7" />
          </div>
          <h1 className="mt-4 font-display text-2xl font-bold">Catalog unavailable</h1>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            {loadError ?? "Ask the admin for a fresh QR code."}
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-6 h-12 w-full rounded-2xl bg-primary font-semibold text-primary-foreground"
          >
            Try again
          </button>
        </div>
      </main>
    );
  }

  return (
    <div className="min-h-screen bg-background pb-28">
      <header className="sticky top-0 z-20 border-b bg-background/90 backdrop-blur">
        <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-3">
          {view === "games" ? (
            <button
              type="button"
              onClick={goToFolders}
              aria-label="Back to folders"
              className="grid size-10 shrink-0 place-items-center rounded-full bg-secondary"
            >
              <ArrowLeft className="size-5" />
            </button>
          ) : (
            <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-primary text-primary-foreground">
              <Gamepad2 className="size-5" />
            </span>
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate font-display font-bold">
              {view === "games" && selectedConsole
                ? getConsole(selectedConsole)?.name
                : catalog.title}
            </p>
            <p className="truncate text-xs text-muted-foreground">
              {view === "games" && selectedConsole
                ? `${folderStats[selectedConsole].available} available games`
                : `Shared by ${catalog.ownerName} · choose a folder`}
            </p>
          </div>
          <span className="hidden rounded-full border bg-card px-3 py-1.5 text-xs font-semibold text-muted-foreground sm:inline-flex">
            <ShieldCheck className="mr-1 size-3.5" /> No login needed
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 pt-6">
        {notice && (
          <div className="mb-4">
            <StatusBanner tone="info" onDismiss={() => setNotice(null)}>
              {notice}
            </StatusBanner>
          </div>
        )}

        {view === "folders" && (
          <section>
            <div className="mb-6">
              <p className="text-sm font-semibold text-primary">Choose your console</p>
              <h1 className="mt-1 font-display text-3xl font-bold tracking-tight">Game folders</h1>
              <p className="mt-2 text-sm text-muted-foreground">
                Tap a folder, add the games you want, then send your name and phone number.
              </p>
            </div>
            <ul className="grid gap-3 sm:grid-cols-2">
              {CONSOLES.map((console) => (
                <li key={console.id}>
                  <ConsoleFolderCard
                    console={console}
                    availableCount={folderStats[console.id].available}
                    hiddenCount={folderStats[console.id].hidden}
                    onClick={() => openConsole(console.id)}
                  />
                </li>
              ))}
            </ul>
            <div className="mt-6 rounded-3xl border bg-card p-5 text-sm text-muted-foreground">
              <p className="font-semibold text-foreground">How to request</p>
              <p className="mt-1">
                Open a folder, tap the little plus icon on a game, then enter your name and phone
                number. Show the finished request QR to the admin so they can scan and save it.
              </p>
            </div>
          </section>
        )}

        {view === "games" && selectedConsole && (
          <section className="space-y-4">
            <div className="rounded-3xl border bg-card p-4 shadow-sm sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-xl font-bold">
                    {getConsole(selectedConsole)?.name} games
                  </h2>
                  <p className="text-sm text-muted-foreground">
                    {folderStats[selectedConsole].available} games available · tap + to add
                  </p>
                </div>
                <select
                  aria-label="Sort games"
                  value={filters.sort}
                  onChange={(event) =>
                    updateFilters({ sort: event.target.value as Filters["sort"] })
                  }
                  className="rounded-full border bg-background px-3 py-2 text-sm"
                >
                  <option value="az">A–Z</option>
                  <option value="newest">Newest</option>
                  <option value="oldest">Oldest</option>
                  <option value="rating">Top rated</option>
                </select>
              </div>
              <label className="mt-4 flex items-center gap-2 rounded-2xl border bg-background px-4 py-3">
                <Search className="size-4 text-muted-foreground" />
                <input
                  value={filters.q}
                  onChange={(event) => updateFilters({ q: event.target.value })}
                  placeholder="Search available games"
                  className="w-full bg-transparent text-base outline-none"
                />
              </label>
              <div className="no-scrollbar -mx-1 mt-3 flex gap-2 overflow-x-auto px-1">
                <Chip active={!filters.genre} onClick={() => updateFilters({ genre: null })}>
                  All genres
                </Chip>
                {genres.slice(0, 12).map((genre) => (
                  <Chip
                    key={genre}
                    active={filters.genre === genre}
                    onClick={() => updateFilters({ genre })}
                  >
                    {genre}
                  </Chip>
                ))}
              </div>
            </div>

            {filteredGames.length === 0 ? (
              <EmptyState
                title="No available games found"
                description="Try another search or go back to the folders."
              />
            ) : (
              <>
                <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
                  {filteredGames.slice(0, limit).map((game) => {
                    const inCart = cartKeys.has(`${selectedConsole}:${game.title}`);
                    return (
                      <li key={game.title} className="relative min-w-0">
                        <button
                          type="button"
                          onClick={() => setOpenGame(game)}
                          className="w-full rounded-lg border bg-card p-1.5 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
                        >
                          <GameCover game={game} className="w-full rounded-md" />
                          <p className="mt-2 text-sm font-bold text-primary">{formatPrice(game.price ?? 0)}</p>
                          <p className="mt-2 truncate text-sm font-semibold">
                            {game.title}
                          </p>
                          <p className="truncate text-xs text-muted-foreground">
                            {[game.year, game.genres?.[0], game.size != null ? formatSize(game.size) : null]
                              .filter(Boolean)
                              .join(" · ")}
                          </p>
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleCart(game)}
                          aria-label={inCart ? `Remove ${game.title}` : `Add ${game.title}`}
                          className={`absolute right-3 top-3 grid size-8 place-items-center rounded-full shadow-md transition active:scale-90 ${inCart ? "bg-primary text-primary-foreground" : "bg-card text-primary hover:bg-brand-soft"}`}
                        >
                          {inCart ? <Check className="size-4" /> : <Plus className="size-4" />}
                        </button>
                      </li>
                    );
                  })}
                </ul>
                {limit < filteredGames.length && (
                  <button
                    type="button"
                    onClick={() => setLimit((current) => current + PAGE * 2)}
                    className="w-full rounded-2xl border bg-card py-3 font-semibold hover:bg-accent"
                  >
                    Show more ({filteredGames.length - limit} left)
                  </button>
                )}
              </>
            )}
          </section>
        )}

        {view === "success" && success && (
          <section className="mx-auto max-w-xl">
            <div className="rounded-3xl border bg-card p-7 text-center shadow-sm">
              <div className="mx-auto grid size-16 place-items-center rounded-3xl bg-emerald-50 text-emerald-700">
                <Check className="size-8" />
              </div>
              <h1 className="mt-5 font-display text-2xl font-bold">Your request QR is ready</h1>
              <p className="mt-2 text-sm text-muted-foreground">
                Show this code to {catalog.ownerName}. They will scan it in their admin app to save
                your name, phone number and selected games.
              </p>
              <div className="mx-auto mt-5 w-fit rounded-3xl border bg-background p-4 shadow-inner">
                <QRCodeCanvas
                  id="customer-request-qr"
                  value={success.qrValue}
                  size={264}
                  level="L"
                  marginSize={2}
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  const canvas = document.getElementById("customer-request-qr") as HTMLCanvasElement | null;
                  if (!canvas) return;
                  const anchor = document.createElement("a");
                  anchor.download = "game-request-qr.png";
                  anchor.href = canvas.toDataURL("image/png");
                  anchor.click();
                }}
                className="mt-3 inline-flex items-center gap-2 rounded-full border bg-background px-4 py-2 text-sm font-semibold"
              >
                <Download className="size-4" /> Save QR image
              </button>
              {success.warning && (
                <div className="mt-4 text-left">
                  <StatusBanner tone="warning">{success.warning}</StatusBanner>
                </div>
              )}
              <div className="mt-5 rounded-2xl border bg-background p-4 text-left">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Summary
                </p>
                <p className="mt-2 font-semibold">
                  {success.request.customerName} · {success.request.customerPhone}
                </p>
                <p className="mt-1 text-sm text-muted-foreground">
                  {formatDateTime(success.request.createdAt)} · {success.request.items.length} games
                </p>
                <ul className="mt-3 space-y-1 text-sm">
                  {success.request.items.map((item) => (
                    <li
                      key={`${item.consoleId}:${item.gameTitle}`}
                      className="flex justify-between gap-3"
                    >
                      <span className="truncate">{item.gameTitle}</span>
                      <span className="shrink-0 font-semibold uppercase text-primary">
                        {getConsole(item.consoleId)?.name}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="mt-5 grid gap-2 sm:grid-cols-2">
                {success.smsHref && (
                  <a
                    href={success.smsHref}
                    className="inline-flex h-12 items-center justify-center gap-2 rounded-2xl bg-primary px-4 font-semibold text-primary-foreground"
                  >
                    <MessageCircle className="size-4" /> Send by SMS
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => void shareRequest()}
                  className="inline-flex h-12 items-center justify-center gap-2 rounded-2xl border bg-background px-4 font-semibold hover:bg-accent"
                >
                  <Copy className="size-4" /> Share / copy
                </button>
              </div>
              <button
                type="button"
                onClick={goToFolders}
                className="mt-4 text-sm font-semibold text-primary hover:underline"
              >
                Browse folders again
              </button>
            </div>
          </section>
        )}
      </main>

      <CartBar
        count={cart.length}
        onOpen={() => setCheckoutOpen(true)}
        onClear={() => setCart([])}
      />

      {openGame && selectedConsole && (
        <Modal
          title={openGame.title}
          onClose={() => setOpenGame(null)}
          footer={
            <button
              type="button"
              onClick={() => {
                toggleCart(openGame);
                setOpenGame(null);
              }}
              className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-primary font-semibold text-primary-foreground"
            >
              {cartKeys.has(`${selectedConsole}:${openGame.title}`) ? (
                <X className="size-4" />
              ) : (
                <ShoppingCart className="size-4" />
              )}
              {cartKeys.has(`${selectedConsole}:${openGame.title}`)
                ? "Remove from request"
                : "Add to request"}
            </button>
          }
        >
          <div className="flex gap-4">
            <div className="w-28 shrink-0">
              <GameCover game={openGame} big />
            </div>
            <div className="min-w-0 flex-1">
              <dl className="space-y-1 text-sm">
                <MetaRow label="Released" value={openGame.year} />
                <MetaRow label="Price" value={formatPrice(openGame.price ?? 0)} />
                <MetaRow
                  label="Storage"
                  value={
                    openGame.size != null
                      ? `${openGame.sizeSrc === "rawg" || openGame.sizeSrc === "admin" ? "" : "~"}${formatSize(openGame.size)}`
                      : undefined
                  }
                />
                <MetaRow
                  label="Age"
                  value={openGame.age != null ? `${openGame.age}+` : undefined}
                />
                <MetaRow
                  label="Rating"
                  value={
                    openGame.rating != null ? (
                      <span className="inline-flex items-center gap-1">
                        <Star className="size-3.5 fill-current text-primary" />
                        {openGame.rating}/100
                      </span>
                    ) : undefined
                  }
                />
              </dl>
            </div>
          </div>
          {!!openGame.genres?.length && (
            <div className="mt-4 flex flex-wrap gap-1.5">
              {openGame.genres.map((genre) => (
                <span
                  key={genre}
                  className="rounded-full bg-accent px-2.5 py-1 text-xs text-accent-foreground"
                >
                  {genre}
                </span>
              ))}
            </div>
          )}
          {openGame.summary && (
            <p className="mt-4 text-sm leading-relaxed text-muted-foreground">{openGame.summary}</p>
          )}
        </Modal>
      )}

      {checkoutOpen && (
        <Modal title="Create your request QR" onClose={() => setCheckoutOpen(false)}>
          {submitError && (
            <div className="mb-4">
              <StatusBanner tone="error" onDismiss={() => setSubmitError(null)}>
                {submitError}
              </StatusBanner>
            </div>
          )}
          <div className="overflow-hidden rounded-xl border bg-background">
            <div className="flex items-center justify-between border-b bg-secondary/60 px-3 py-2">
              <p className="text-sm font-semibold">
                {cart.length} selected {cart.length === 1 ? "game" : "games"}
              </p>
            </div>
            <div className="max-h-[45vh] overflow-y-auto">
              <table className="w-full table-fixed text-sm">
                <thead className="sticky top-0 bg-background text-[11px] uppercase tracking-wide text-muted-foreground">
                  <tr className="border-b">
                    <th className="px-3 py-2 text-left font-semibold">Game</th>
                    <th className="w-[72px] px-1 py-2 text-right font-semibold">Storage</th>
                    <th className="w-[76px] px-1 py-2 text-right font-semibold">Price</th>
                    <th className="w-9" aria-label="Remove" />
                  </tr>
                </thead>
                <tbody>
                  {cart.map((item) => (
                    <tr key={`${item.consoleId}:${item.title}`} className="border-b last:border-b-0 odd:bg-muted/30">
                      <td className="px-3 py-2">
                        <p className="truncate font-medium">{item.title}</p>
                        <p className="text-[11px] uppercase text-muted-foreground">{item.consoleId}</p>
                      </td>
                      <td className="px-1 py-2 text-right tabular-nums text-muted-foreground">
                        {item.size != null ? formatSize(item.size) : "—"}
                      </td>
                      <td className="px-1 py-2 text-right font-medium tabular-nums">
                        {formatPrice(item.price ?? 0)}
                      </td>
                      <td className="pr-2 text-right">
                        <button
                          type="button"
                          onClick={() =>
                            setCart((current) =>
                              current.filter(
                                (entry) =>
                                  `${entry.consoleId}:${entry.title}` !==
                                  `${item.consoleId}:${item.title}`,
                              ),
                            )
                          }
                          className="grid size-7 place-items-center rounded-full text-destructive hover:bg-destructive/10"
                          aria-label={`Remove ${item.title}`}
                        >
                          <X className="size-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <table className="w-full table-fixed border-t-2 bg-brand-soft text-sm">
              <tbody>
                <tr>
                  <td className="px-3 py-2.5 font-display font-bold">Total</td>
                  <td className="w-[72px] px-1 py-2.5 text-right font-semibold tabular-nums">
                    {formatSize(totalSize(cart))}
                  </td>
                  <td className="w-[76px] px-1 py-2.5 text-right font-bold tabular-nums text-primary">
                    {formatPrice(totalPrice(cart))}
                  </td>
                  <td className="w-9" />
                </tr>
              </tbody>
            </table>
            <div className="border-t bg-brand-soft px-3 py-3">
              <div className="flex items-center justify-between gap-3 text-sm">
                <span className="font-semibold">Estimated time</span>
                <span className="shrink-0 font-bold tabular-nums text-primary">
                  {formatTransferTime(totalTransferMinutes(cart))}
                </span>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                Based on game storage and console type. Actual time may vary.
                {cart.some(item => item.size == null) && " Games without storage sizes are not included."}
              </p>
            </div>
          </div>
          <form
            className="mt-4 space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              void submitRequest();
            }}
          >
            <Field label="Your name" htmlFor="customer-name">
              <input
                id="customer-name"
                value={customerName}
                onChange={(event) => setCustomerName(event.target.value)}
                className={inputClass}
                placeholder="Full name"
                autoComplete="name"
                required
              />
            </Field>
            <Field
              label="Phone number"
              htmlFor="customer-phone"
              hint="10 digits. The admin uses this to contact you about the request."
            >
              <input
                id="customer-phone"
                value={customerPhone}
                onChange={(event) => setCustomerPhone(event.target.value.replace(/\D/g, "").slice(0, 10))}
                className={inputClass}
                placeholder="0600000000"
                inputMode="numeric"
                maxLength={10}
                pattern="[0-9]{10}"
                autoComplete="tel"
                required
              />
            </Field>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-primary font-semibold text-primary-foreground disabled:opacity-60"
            >
              <QrCode className="size-4" /> {submitting ? "Creating QR…" : "Generate request QR"}
            </button>
          </form>
          <div className="mt-4 flex items-center justify-center gap-2 text-xs text-muted-foreground">
            <Smartphone className="size-3.5" /> No account or login is required
          </div>
        </Modal>
      )}
    </div>
  );
}

function MetaRow({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex gap-2">
      <dt className="w-20 shrink-0 text-muted-foreground">{label}</dt>
      <dd className="font-medium">{value ?? "—"}</dd>
    </div>
  );
}

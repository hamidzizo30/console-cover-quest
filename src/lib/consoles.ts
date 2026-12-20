export type Game = {
  title: string;
  price?: number;
  cover?: string;
  year?: number;
  genres?: string[];
  age?: number;
  rating?: number;
  summary?: string;
  /** Estimated install size in GB. */
  size?: number;
  /** "rawg" when the size comes from RAWG's storage requirement, otherwise an estimate. */
  sizeSrc?: string;
};

export const CONSOLE_IDS = ["ps5", "ps4", "ps3", "ps2", "xbox360"] as const;
export type ConsoleId = (typeof CONSOLE_IDS)[number];

export type ConsoleDefinition = {
  id: ConsoleId;
  name: string;
  maker: string;
  ready: boolean;
  accent: string;
};

export const CONSOLES: readonly ConsoleDefinition[] = [
  {
    id: "ps5",
    name: "PS5",
    maker: "PlayStation",
    ready: true,
    accent: "from-blue-500/20 to-indigo-500/10",
  },
  {
    id: "ps4",
    name: "PS4",
    maker: "PlayStation",
    ready: true,
    accent: "from-indigo-500/20 to-sky-500/10",
  },
  {
    id: "ps3",
    name: "PS3",
    maker: "PlayStation",
    ready: true,
    accent: "from-violet-500/20 to-blue-500/10",
  },
  {
    id: "ps2",
    name: "PS2",
    maker: "PlayStation",
    ready: true,
    accent: "from-slate-500/20 to-indigo-500/10",
  },
  {
    id: "xbox360",
    name: "Xbox 360",
    maker: "Xbox",
    ready: true,
    accent: "from-emerald-500/20 to-lime-500/10",
  },
];

export function isConsoleId(value: string): value is ConsoleId {
  return (CONSOLE_IDS as readonly string[]).includes(value);
}

export function getConsole(id: string): ConsoleDefinition | undefined {
  return CONSOLES.find((console) => console.id === id);
}

export const coverUrl = (id: string, size: "t_cover_big" | "t_cover_big_2x" = "t_cover_big") =>
  id.startsWith("/") || id.startsWith("https://") ? id : `https://images.igdb.com/igdb/image/upload/${size}/${id}.jpg`;

export type Filters = {
  q: string;
  genre: string | null;
  maxAge: number | null;
  sort: "az" | "newest" | "oldest" | "rating";
};

export function filterGames(games: Game[], f: Filters): Game[] {
  const q = f.q.trim().toLowerCase();
  const out = games.filter(
    (g) =>
      (!q || g.title.toLowerCase().includes(q)) &&
      (!f.genre || g.genres?.includes(f.genre)) &&
      (f.maxAge == null || (g.age != null && g.age <= f.maxAge)),
  );
  const s = f.sort;
  out.sort((a, b) =>
    s === "newest"
      ? (b.year ?? 0) - (a.year ?? 0)
      : s === "oldest"
        ? (a.year ?? 9999) - (b.year ?? 9999)
        : s === "rating"
          ? (b.rating ?? 0) - (a.rating ?? 0)
          : a.title.localeCompare(b.title),
  );
  return out;
}

export function availableGames(games: Game[], hidden: ReadonlySet<string>): Game[] {
  return games.filter((game) => !hidden.has(game.title));
}

export function chunk<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const today = new Date();
  const sameDay =
    date.getFullYear() === today.getFullYear() &&
    date.getMonth() === today.getMonth() &&
    date.getDate() === today.getDate();
  const time = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit" }).format(
    date,
  );
  if (sameDay) return `Today at ${time}`;
  return new Intl.DateTimeFormat(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

/** Formats a GB amount, e.g. 0.8 → "800 MB", 45 → "45 GB", 1530 → "1.53 TB". */
export function formatSize(gb: number): string {
  if (gb < 1) return `${Math.round(gb * 1000)} MB`;
  if (gb >= 1000) return `${(gb / 1000).toFixed(2)} TB`;
  return `${Number.isInteger(gb) ? gb : gb.toFixed(1)} GB`;
}

/** Sum of the estimated sizes of the given items (missing sizes count as 0). */
export function totalSize(items: ReadonlyArray<{ size?: number }>): number {
  return Math.round(items.reduce((sum, item) => sum + (item.size ?? 0), 0) * 10) / 10;
}

/** Minutes per GB, using the shop's console-specific transfer rates. */
const MINUTES_PER_GB: Record<ConsoleId, number> = {
  ps5: 0.3,
  ps4: 0.6,
  ps3: 0.9,
  xbox360: 0.9,
  ps2: 12,
};

export function totalTransferMinutes(
  items: ReadonlyArray<{ consoleId: ConsoleId; size?: number }>,
): number {
  return Math.ceil(items.reduce((sum, item) => {
    const size = item.size;
    return sum + (size != null && Number.isFinite(size) && size > 0
      ? size * MINUTES_PER_GB[item.consoleId]
      : 0);
  }, 0));
}

export function formatTransferTime(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  return hours === 0 ? `${remainder} min` : `${hours} hr${remainder ? ` ${remainder} min` : ''}`;
}

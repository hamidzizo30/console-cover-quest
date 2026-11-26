export type Game = {
  title: string;
  cover?: string;
  year?: number;
  genres?: string[];
  age?: number;
  rating?: number;
  summary?: string;
};

export const CONSOLES = [
  { id: "ps5", name: "PS5", maker: "PlayStation", ready: false },
  { id: "ps4", name: "PS4", maker: "PlayStation", ready: true },
  { id: "ps3", name: "PS3", maker: "PlayStation", ready: false },
  { id: "ps2", name: "PS2", maker: "PlayStation", ready: false },
  { id: "xbox360", name: "Xbox 360", maker: "Xbox", ready: false },
] as const;

export type ConsoleId = (typeof CONSOLES)[number]["id"];

export const coverUrl = (id: string, size: "t_cover_big" | "t_cover_big_2x" = "t_cover_big") =>
  `https://images.igdb.com/igdb/image/upload/${size}/${id}.jpg`;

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

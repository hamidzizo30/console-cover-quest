import { useEffect, useState } from "react";

import { CONSOLE_IDS, type ConsoleId, type Game, isConsoleId } from "./consoles";
import type { HiddenMap } from "./types";
import { DEFAULT_PRICES } from './game-values';

export type { HiddenMap } from "./types";

const gamePromises = new Map<ConsoleId, Promise<Game[]>>();

function normalizeGame(value: unknown): Game | null {
  if (typeof value !== "object" || value === null) return null;
  const record = value as Record<string, unknown>;
  if (typeof record["title"] !== "string" || !record["title"].trim()) return null;
  const game: Game = { title: record["title"] };
  if (typeof record["cover"] === "string" && record["cover"]) game.cover = record["cover"];
  if (typeof record["year"] === "number" && Number.isFinite(record["year"]))
    game.year = record["year"];
  if (Array.isArray(record["genres"]))
    game.genres = record["genres"].filter((x): x is string => typeof x === "string");
  if (typeof record["age"] === "number" && Number.isFinite(record["age"])) game.age = record["age"];
  if (typeof record["rating"] === "number" && Number.isFinite(record["rating"]))
    game.rating = record["rating"];
  if (typeof record["summary"] === "string" && record["summary"]) game.summary = record["summary"];
  if (typeof record["size"] === "number" && Number.isFinite(record["size"]) && record["size"] > 0)
    game.size = record["size"];
  if (record["sizeSrc"] === "rawg") game.sizeSrc = "rawg";
  return game;
}

export function loadGames(consoleId: ConsoleId): Promise<Game[]> {
  if (typeof window === "undefined") return Promise.resolve([]);
  const existing = gamePromises.get(consoleId);
  if (existing) return existing;
  const promise = fetch(`/data/${consoleId}.json`)
    .then((response) => {
      if (!response.ok) throw new Error(`Could not load the ${consoleId.toUpperCase()} library`);
      return response.json() as Promise<unknown>;
    })
    .then((payload) =>
      Array.isArray(payload) ? payload.map(normalizeGame).filter((x): x is Game => x !== null).map(game => ({ ...game, price: DEFAULT_PRICES[consoleId] })) : [],
    )
    .catch((error) => {
      gamePromises.delete(consoleId);
      throw error;
    });
  gamePromises.set(consoleId, promise);
  return promise;
}

export async function loadAllGames(): Promise<Record<ConsoleId, Game[]>> {
  const entries = await Promise.all(
    CONSOLE_IDS.map(async (id) => [id, await loadGames(id)] as const),
  );
  return Object.fromEntries(entries) as Record<ConsoleId, Game[]>;
}

export function useGames(consoleId: ConsoleId | null): {
  games: Game[];
  loading: boolean;
  error: string | null;
} {
  const [games, setGames] = useState<Game[]>([]);
  const [loading, setLoading] = useState(Boolean(consoleId));
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!consoleId || !isConsoleId(consoleId)) {
      setGames([]);
      setLoading(false);
      setError(null);
      return;
    }
    let alive = true;
    setLoading(true);
    setError(null);
    loadGames(consoleId)
      .then((result) => {
        if (alive) setGames(result);
      })
      .catch((cause: unknown) => {
        if (alive) setError(cause instanceof Error ? cause.message : "Could not load games");
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [consoleId]);

  return { games, loading, error };
}

export function emptyHiddenMap(): HiddenMap {
  return {
    ps5: new Set(),
    ps4: new Set(),
    ps3: new Set(),
    ps2: new Set(),
    xbox360: new Set(),
  };
}

export function hiddenMapFromExclusions(
  exclusions: ReadonlyArray<{ consoleId: string; gameKey: string }>,
): HiddenMap {
  const hidden = emptyHiddenMap();
  for (const exclusion of exclusions) {
    if (isConsoleId(exclusion.consoleId)) hidden[exclusion.consoleId].add(exclusion.gameKey);
  }
  return hidden;
}

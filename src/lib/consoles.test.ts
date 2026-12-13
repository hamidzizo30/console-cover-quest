import { describe, expect, it } from "vitest";

import { availableGames, filterGames, isConsoleId, type Game } from "./consoles";

const games: Game[] = [
  { title: "Alpha", year: 2015, genres: ["Shooter"], age: 18 },
  { title: "Beta", year: 2020, genres: ["Puzzle"], age: 3 },
  { title: "Gamma", genres: ["Puzzle"] },
];
const base = { q: "", genre: null, maxAge: null, sort: "az" as const };

describe("filterGames", () => {
  it("filters by genre", () => {
    expect(filterGames(games, { ...base, genre: "Puzzle" }).map((g) => g.title)).toEqual([
      "Beta",
      "Gamma",
    ]);
  });
  it("age limit keeps only games rated at or under it", () => {
    expect(filterGames(games, { ...base, maxAge: 10 }).map((g) => g.title)).toEqual(["Beta"]);
  });
  it("the highest age limit keeps rated games but excludes games without an age rating", () => {
    expect(filterGames(games, { ...base, maxAge: 21 }).map((g) => g.title)).toEqual([
      "Alpha",
      "Beta",
    ]);
  });
  it("newest first", () => {
    expect(filterGames(games, { ...base, sort: "newest" })[0]?.title).toBe("Beta");
  });
});

describe("catalog helpers", () => {
  it("recognizes supported console folders", () => {
    expect(isConsoleId("ps4")).toBe(true);
    expect(isConsoleId("xbox360")).toBe(true);
    expect(isConsoleId("switch")).toBe(false);
  });
  it("removes admin-hidden games from the public catalog", () => {
    const hidden = new Set(["Beta"]);
    expect(availableGames(games, hidden).map((game) => game.title)).toEqual(["Alpha", "Gamma"]);
  });
});

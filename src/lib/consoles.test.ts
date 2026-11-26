import { describe, expect, it } from "vitest";
import { filterGames, type Game } from "./consoles";

const games: Game[] = [
  { title: "Alpha", year: 2015, genres: ["Shooter"], age: 18 },
  { title: "Beta", year: 2020, genres: ["Puzzle"], age: 3 },
  { title: "Gamma", genres: ["Puzzle"] },
];
const base = { q: "", genre: null, maxAge: null, sort: "az" as const };

describe("filterGames", () => {
  it("filters by genre", () => {
    expect(filterGames(games, { ...base, genre: "Puzzle" }).map((g) => g.title)).toEqual(["Beta", "Gamma"]);
  });
  it("age limit keeps only games rated at or under it", () => {
    expect(filterGames(games, { ...base, maxAge: 12 }).map((g) => g.title)).toEqual(["Beta"]);
  });
  it("newest first", () => {
    expect(filterGames(games, { ...base, sort: "newest" })[0]?.title).toBe("Beta");
  });
});

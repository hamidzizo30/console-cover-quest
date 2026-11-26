import { describe, expect, it } from "vitest";

import type { ConsoleId, Game } from "./consoles";
import { emptyHiddenMap } from "./game-data";
import {
  buildShareParam,
  hiddenMapFromShare,
  parseShareParam,
  shareUrl,
  shareUrlForBase,
} from "./share";

const sampleGames: Game[] = [
  { title: "Alpha", year: 2015, genres: ["Shooter"] },
  { title: "Beta", year: 2020, genres: ["Puzzle"] },
  { title: "Gamma", genres: ["Arcade"] },
  { title: "Delta", year: 1999, genres: ["Racing"] },
];

const gamesByConsole = {
  ps5: sampleGames,
  ps4: sampleGames,
  ps3: sampleGames,
  ps2: sampleGames,
  xbox360: sampleGames,
} satisfies Record<ConsoleId, Game[]>;

describe("QR share payload", () => {
  it("round-trips hidden game indices without embedding a login route", () => {
    const hidden = emptyHiddenMap();
    hidden.ps4.add("Beta");
    hidden.ps4.add("Delta");
    hidden.ps2.add("Alpha");

    const param = buildShareParam({
      catalogId: "local-catalog",
      title: "Djamal's Game Shelf",
      ownerName: "Djamal",
      contact: "+213600000000",
      hiddenByConsole: hidden,
      gamesByConsole,
    });
    const payload = parseShareParam(param);
    expect(payload.c).toBe("local-catalog");
    expect(payload.o).toBe("Djamal");

    const decoded = hiddenMapFromShare(payload, gamesByConsole);
    expect([...decoded.ps4].sort()).toEqual(["Beta", "Delta"]);
    expect([...decoded.ps2]).toEqual(["Alpha"]);
    expect(decoded.ps5.size).toBe(0);

    const url = shareUrl("https://example.com", "local-catalog", param);
    expect(url.startsWith("https://example.com/c/local-catalog?share=")).toBe(true);
    expect(url).not.toContain("/admin");
    expect(url).not.toContain("login");
  });

  it("builds a hash-history QR link for a GitHub Pages subpath", () => {
    const url = shareUrlForBase(
      "https://hamidzizo30.github.io",
      "/console-cover-quest/",
      "local-catalog",
      "ABC123",
    );
    expect(url).toBe(
      "https://hamidzizo30.github.io/console-cover-quest/#/console-cover-quest/c/local-catalog?share=ABC123",
    );
    expect(url).not.toContain("/admin");
    expect(url).not.toContain("login");
  });

  it("rejects a payload that is not a Game Shelf catalog", () => {
    const invalid = btoa(JSON.stringify({ v: 2, c: "oops" }));
    expect(() => parseShareParam(invalid)).toThrow();
  });
});

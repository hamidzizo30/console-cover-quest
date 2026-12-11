import { describe, expect, it } from "vitest";

import ps2 from "../../public/data/ps2.json";
import ps3 from "../../public/data/ps3.json";
import ps4 from "../../public/data/ps4.json";
import ps5 from "../../public/data/ps5.json";
import xbox360 from "../../public/data/xbox360.json";

const catalogs = { ps2, ps3, ps4, ps5, xbox360 };

const correctedCovers: Record<string, Record<string, string>> = {
  ps5: {
    "Marvel's Spider-Man 2": "cobg1k",
  },
  ps4: {
    "A Way Out": "co1vca",
    "Assassin's Creed Mirage (Deluxe Edition)": "co57l0",
    "Call of Duty: Modern Warfare (2019)": "co1rsg",
    "Hitman (2016, GOTY)": "co24wx",
    "Hollow Knight: Voidheart Edition": "cobfzp",
    "LEGO Ninjago Movie Videogame": "co253j",
    "Life is Strange (2015)": "co1r8e",
    "Mafia: Definitive Edition": "co26vl",
    "Marvel's Spider-Man (2018)": "co1r77",
    "NieR Replicant ver.1.22": "co5h0n",
    "Offroad Racing: Buggy X ATV X Moto": "co2iur",
    "One Piece: Pirate Warriors 4": "co2m9q",
    "PES 2027 (PatchMonster)": "/covers/pes-monster-2027.png",
    "Resident Evil 0 HD Remaster": "co1z3p",
    "Resident Evil 4 (2005 HD)": "cobsxl",
    "Resident Evil HD Remaster": "co1taw",
    "Red Dead Redemption (2023 port)": "co8y6p",
    "Sly Cooper: Thieves in Time": "co2rbv",
    "Sonic x Shadow Generations": "co8byo",
    "The Last Guardian": "co271e",
    "The Witcher 3: Wild Hunt (GOTY)": "co1wz4",
    Unravel: "co95jp",
  },
  ps3: {
    "God of War Collection Volume II": "co2ene",
  },
  ps2: {
    Bully: "cocd6z",
    Black: "co8c32",
    "The Warriors": "co2yzp",
    "Max Payne": "co3wb2",
    "Need for Speed: Most Wanted": "co6b1f",
  },
  xbox360: {
    "Need for Speed: Most Wanted (2005)": "co209j",
    "Resident Evil HD Remaster": "co1taw",
  },
};

describe("corrected game artwork", () => {
  it("uses the verified cover for every flagged title", () => {
    for (const [consoleId, fixes] of Object.entries(correctedCovers)) {
      const catalog = catalogs[consoleId as keyof typeof catalogs];
      for (const [title, cover] of Object.entries(fixes)) {
        expect(catalog.find((game) => game.title === title)?.cover, `${consoleId}: ${title}`).toBe(
          cover,
        );
      }
    }
  });

  it("has artwork for every game in every console catalog", () => {
    for (const [consoleId, catalog] of Object.entries(catalogs)) {
      expect(
        catalog.filter((game) => !game.cover).map((game) => game.title),
        `${consoleId} games without covers`,
      ).toEqual([]);
    }
  });
});

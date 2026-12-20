import { describe, expect, it } from "vitest";

import { formatSize, formatTransferTime, totalSize, totalTransferMinutes } from "./consoles";

describe("request storage total", () => {
  it("adds the sizes of all requested games", () => {
    expect(totalSize([{ size: 45 }, { size: 12.5 }, { size: 0.8 }])).toBe(58.3);
  });
  it("counts games without a size as zero", () => {
    expect(totalSize([{ size: 10 }, {}])).toBe(10);
  });
  it("formats MB, GB and TB", () => {
    expect(formatSize(0.8)).toBe("800 MB");
    expect(formatSize(45)).toBe("45 GB");
    expect(formatSize(1530)).toBe("1.53 TB");
  });
});

describe("receipt time estimates", () => {
  it("estimates 30 minutes for 100 GB of PS5 games", () => {
    expect(totalTransferMinutes([{ consoleId: 'ps5', size: 100 }])).toBe(30);
  });
  it("estimates 60 minutes for 100 GB of PS4 games", () => {
    expect(totalTransferMinutes([{ consoleId: 'ps4', size: 100 }])).toBe(60);
  });
  it("estimates 90 minutes for 100 GB of PS3 games", () => {
    expect(totalTransferMinutes([{ consoleId: 'ps3', size: 100 }])).toBe(90);
  });
  it("estimates 90 minutes for 100 GB of Xbox 360 games", () => {
    expect(totalTransferMinutes([{ consoleId: 'xbox360', size: 100 }])).toBe(90);
  });
  it("estimates 120 minutes for 10 GB of PS2 games", () => {
    expect(totalTransferMinutes([{ consoleId: 'ps2', size: 10 }])).toBe(120);
  });
  it("scales current storage sizes and adds mixed-console times", () => {
    expect(totalTransferMinutes([
      { consoleId: 'ps5', size: 50 }, { consoleId: 'ps4', size: 50 },
      { consoleId: 'ps3', size: 50 }, { consoleId: 'xbox360', size: 50 },
      { consoleId: 'ps2', size: 5 },
    ])).toBe(195);
  });
  it("rounds up only the final total to a whole minute", () => {
    expect(totalTransferMinutes([{ consoleId: 'ps5', size: 1 }, { consoleId: 'ps5', size: 1 }])).toBe(1);
  });
  it("does not invent time for missing or invalid storage", () => {
    expect(totalTransferMinutes([{ consoleId: 'ps5' }, { consoleId: 'ps2', size: -1 }])).toBe(0);
    expect(totalTransferMinutes([])).toBe(0);
  });
  it("displays minutes and hours clearly", () => {
    expect(formatTransferTime(30)).toBe('30 min');
    expect(formatTransferTime(120)).toBe('2 hr');
    expect(formatTransferTime(195)).toBe('3 hr 15 min');
  });
});

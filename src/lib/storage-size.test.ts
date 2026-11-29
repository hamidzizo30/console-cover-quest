import { describe, expect, it } from "vitest";

import { formatSize, totalSize } from "./consoles";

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

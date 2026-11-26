import { afterEach, describe, expect, it } from "vitest";

import { browserQueryParam } from "./base";

const originalHref = typeof window === "undefined" ? "" : window.location.href;

afterEach(() => {
  if (typeof window !== "undefined" && originalHref) {
    window.history.replaceState({}, "", originalHref);
  }
});

describe("browser URL helpers", () => {
  it("reads a share payload from a hash-history query", () => {
    window.history.replaceState(
      {},
      "",
      "/console-cover-quest/#/console-cover-quest/c/local-catalog?share=ABC123",
    );
    expect(browserQueryParam("share")).toBe("ABC123");
  });

  it("still reads a normal query string", () => {
    window.history.replaceState({}, "", "/c/local-catalog?share=XYZ789");
    expect(browserQueryParam("share")).toBe("XYZ789");
  });
});

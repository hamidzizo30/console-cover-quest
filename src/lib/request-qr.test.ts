import { describe, expect, it } from "vitest";

import { decodeRequestQr, encodeRequestQr } from "./request-qr";
import type { AdminRequest } from "./types";

const request: AdminRequest = {
  id: "7d3db6a1-82ce-4c2b-a4a9-e56ed0f0c37d",
  customerName: "Amine Benali",
  customerPhone: "+213 600 000 000",
  status: "new",
  createdAt: "2026-11-27T06:30:00.000Z",
  items: [
    { consoleId: "ps4", gameTitle: "The Last of Us Part II" },
    { consoleId: "xbox360", gameTitle: "Halo 3" },
  ],
};

describe("customer request QR", () => {
  it("carries the customer name, phone, date and exact selected games", () => {
    const code = encodeRequestQr(request, "catalog-123");
    const decoded = decodeRequestQr(code);
    expect(decoded.catalogId).toBe("catalog-123");
    expect(decoded.request).toEqual(request);
  });

  it("rejects a QR code that is not a Game Shelf request", () => {
    expect(() => decodeRequestQr("https://example.com")).toThrow(
      "This is not a Game Shelf request QR code",
    );
  });

  it("keeps a typical fifty-game request within the QR size limit", () => {
    const large: AdminRequest = {
      ...request,
      items: Array.from({ length: 50 }, (_, index) => ({
        consoleId: "ps4",
        gameTitle: `Example Game ${index + 1}`,
      })),
    };
    const decoded = decodeRequestQr(encodeRequestQr(large, "catalog-123"));
    expect(decoded.request.items).toHaveLength(50);
  });
});

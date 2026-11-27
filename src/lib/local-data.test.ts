import { beforeEach, describe, expect, it } from "vitest";

import {
  addLocalRequest,
  createLocalAdmin,
  ensureLocalSeed,
  getLocalCatalog,
  markLocalRequestRead,
  newLocalRequest,
  setLocalHidden,
  verifyLocalAdmin,
} from "./local-data";

describe("local admin fallback", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("seeds and verifies the preinstalled Djamal / 0102 account", async () => {
    await ensureLocalSeed();
    const good = await verifyLocalAdmin("Djamal", "0102");
    expect(good?.account.username).toBe("djamal");
    expect(good?.catalog.title).toBe("Djamal's Game Shelf");
    expect(await verifyLocalAdmin("djamal", "9999")).toBeNull();
  });

  it("creates an admin catalog, hides games and records a dated request", async () => {
    await ensureLocalSeed();
    const admin = await createLocalAdmin({
      username: "Sara",
      password: "1234",
      displayName: "Sara",
    });
    expect(admin.username).toBe("sara");

    setLocalHidden(admin.id, "ps4", ["Alpha", "Beta"], false);
    expect(getLocalCatalog(admin.id)?.hidden.ps4).toEqual(["Alpha", "Beta"]);
    setLocalHidden(admin.id, "ps4", ["Alpha"], true);
    expect(getLocalCatalog(admin.id)?.hidden.ps4).toEqual(["Beta"]);

    const request = newLocalRequest({
      customerName: "Amine",
      customerPhone: "06 00 00 00 00",
      items: [{ consoleId: "ps4", gameTitle: "Beta" }],
    });
    addLocalRequest(admin.id, request);
    addLocalRequest(admin.id, request);
    expect(getLocalCatalog(admin.id)?.requests).toHaveLength(1);
    const withRequest = getLocalCatalog(admin.id);
    expect(withRequest?.requests[0]?.customerName).toBe("Amine");
    expect(withRequest?.requests[0]?.status).toBe("new");
    expect(withRequest?.requests[0]?.createdAt).toBeTruthy();

    markLocalRequestRead(admin.id, request.id);
    expect(getLocalCatalog(admin.id)?.requests[0]?.status).toBe("read");
  });
});

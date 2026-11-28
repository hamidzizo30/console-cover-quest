import { describe, expect, it } from "vitest";
import { isValidCustomerPhone } from "./validation";

describe("customer phone", () => {
  it("accepts exactly 10 digits", () => {
    expect(isValidCustomerPhone("0612345678")).toBe(true);
    expect(isValidCustomerPhone("06 12 34 56 78")).toBe(true);
  });
  it("rejects other lengths or letters", () => {
    expect(isValidCustomerPhone("061234567")).toBe(false);
    expect(isValidCustomerPhone("06123456789")).toBe(false);
    expect(isValidCustomerPhone("06123456ab")).toBe(false);
  });
});

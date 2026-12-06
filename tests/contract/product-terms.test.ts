import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ExportedSurface, PRODUCT_TERMS } from "./product-terms";

const surface = ExportedSurface.read(join(import.meta.dirname, "..", ".."));

describe("the library's exported surface carries no product vocabulary (constitution I, FR-004)", () => {
  it("exports no name and defines no token that belongs to a product", () => {
    expect(surface.productTermsFound(PRODUCT_TERMS)).toEqual([]);
  });

  it("sees what it guards: a product name would be caught", () => {
    expect(surface.productTermsFound(["Grid"]).length).toBeGreaterThan(0);
  });
});

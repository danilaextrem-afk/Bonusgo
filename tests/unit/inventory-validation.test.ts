import { describe, expect, it } from "vitest";
import { inventoryFields } from "@/server/inventory/validation";
const valid = { companyId: "company", sku: " SKU-1 ", name: "Товар", warehouse: "4", store: "3" };
describe("inventory validation", () => {
  it("parses separate quantities and trims sku", () => expect(inventoryFields.parse(valid)).toMatchObject({sku:"SKU-1", warehouse:4, store:3}));
  it.each(["", "-1", "1.5", "1e2", "10000001"])("rejects invalid quantities %s", warehouse => expect(inventoryFields.safeParse({...valid, warehouse}).success).toBe(false));
  it("rejects an invalid revision", () => expect(inventoryFields.safeParse({...valid, revision:"-1"}).success).toBe(false));
  it("accepts revision zero", () => expect(inventoryFields.parse({...valid, revision:"0"}).revision).toBe(0));
});

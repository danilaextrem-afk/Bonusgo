import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("next/headers", async () => (await import("./helpers")).nextHeadersMock);
vi.mock("next/navigation", async () => (await import("./helpers")).nextNavigationMock);
import { createCompany, getPlatformStats } from "@/server/loyalty/service";
import { expireSubscriptions } from "@/server/payments/service";
import { db, schema } from "@/server/db";
import { eq } from "drizzle-orm";
import { makeUser, resetDb } from "./helpers";
beforeEach(resetDb);
describe("seven-day TOP trial", () => {
  it("grants once even across concurrent company creations, without payment", async () => {
    const user = await makeUser({ createdAt: new Date() });
    const before = Date.now();
    const companies = await Promise.all(["A", "B"].map(name => createCompany(user.id, { name, country: "RU" })));
    const trial = companies.find(c => c.plan === "TOP")!;
    expect(companies.filter(c => c.plan === "TOP")).toHaveLength(1);
    expect(trial.planExpiresAt!.getTime()).toBeGreaterThanOrEqual(before + 604800000);
    expect(await db.select().from(schema.payments)).toHaveLength(0);
    expect((await getPlatformStats()).total.paidCompanies).toBe(0);
    await expireSubscriptions(new Date(trial.planExpiresAt!.getTime() + 1));
    const [updated] = await db.select().from(schema.companies).where(eq(schema.companies.id,trial.id));
    expect(updated.plan).toBe("FREE");
    expect((await createCompany(user.id,{ name:"C",country:"RU" })).plan).toBe("FREE");
  });
  it("does not grant trial to an existing account", async () => {
    const user = await makeUser({ createdAt: new Date("2026-12-01T00:00:00Z") });
    expect((await createCompany(user.id,{ name:"Existing", country:"RU" })).plan).toBe("FREE");
  });
});

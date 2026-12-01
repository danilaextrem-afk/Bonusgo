"use server";
import { and, eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { actionCtx } from "@/components/app/data";
import { guard, parseForm, UiError } from "@/components/app/action-utils";
import type { ActionState } from "@/components/app/action-types";
import { db, schema } from "@/server/db";
import { inventoryFields } from "@/server/inventory/validation";

export async function saveInventoryAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const result = await guard(async () => {
    const v = parseForm(inventoryFields, fd);
    const { company } = await actionCtx(v.companyId, ["OWNER", "MANAGER"]);
    const patch = { name: v.name, warehouse: v.warehouse, store: v.store, updatedAt: new Date() };
    if (v.revision === undefined) {
      const rows = await db.insert(schema.inventory).values({ companyId: company.id, sku: v.sku, ...patch })
        .onConflictDoNothing({ target: [schema.inventory.companyId, schema.inventory.sku] }).returning({ id: schema.inventory.id });
      if (!rows.length) throw new UiError("Артикул уже существует. Обновите страницу и измените его остатки.");
    } else {
      const rows = await db.update(schema.inventory)
        .set({ ...patch, revision: sql`${schema.inventory.revision} + 1` })
        .where(and(eq(schema.inventory.companyId, company.id), eq(schema.inventory.sku, v.sku), eq(schema.inventory.revision, v.revision)))
        .returning({ id: schema.inventory.id });
      if (!rows.length) throw new UiError("Остатки уже изменились или товар не найден. Обновите страницу.");
    }
  });
  if (!result.ok) return { error: result.error };
  revalidatePath("/app/inventory");
  return { ok: "Остатки сохранены" };
}

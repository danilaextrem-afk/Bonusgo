import { z } from "zod";
const quantity = z.string().regex(/^\d{1,8}$/, "Укажите целое неотрицательное количество").transform(Number).pipe(z.number().int().min(0).max(10_000_000));
export const inventoryFields = z.object({
  companyId: z.string().min(1).max(64),
  sku: z.string().trim().min(1).max(100),
  name: z.string().trim().min(1).max(160),
  warehouse: quantity,
  store: quantity,
  revision: z.string().regex(/^\d{1,10}$/).transform(Number).pipe(z.number().int().min(0).max(2147483646)).optional(),
});

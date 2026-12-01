import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/server/db";
import { requireCompanyContext } from "@/components/app/data";
import { ActionForm } from "@/components/app/ActionForm";
import { SubmitButton } from "@/components/app/SubmitButton";
import { PageHeader, Empty } from "@/components/app/ui";
import { saveInventoryAction } from "./actions";

export const dynamic = "force-dynamic";
export default async function InventoryPage() {
  const { company } = await requireCompanyContext();
  const items = await db.select().from(schema.inventory)
    .where(eq(schema.inventory.companyId, company.id)).orderBy(asc(schema.inventory.sku)).limit(500);
  return <>
    <PageHeader title="Товары и остатки" subtitle="Раздельный учёт склада и магазина" />
    <p className="mb-4 text-sm text-muted">Ручной учёт. Остатки сохраняются в общей базе компании; внешняя синхронизация пока не подключена.</p>
    <div className="card mb-4">
      <h2 className="mb-3 font-semibold">Добавить товар</h2>
      <ActionForm action={saveInventoryAction} resetOnOk className="space-y-3">
        <input type="hidden" name="companyId" value={company.id} />
        <label className="block">Артикул<input className="input w-full" name="sku" required maxLength={100} /></label>
        <label className="block">Название<input className="input w-full" name="name" required maxLength={160} /></label>
        <div className="grid grid-cols-2 gap-3">
          <label>Склад<input className="input w-full" type="number" min={0} max={10000000} step={1} name="warehouse" defaultValue={0} required /></label>
          <label>Магазин<input className="input w-full" type="number" min={0} max={10000000} step={1} name="store" defaultValue={0} required /></label>
        </div>
        <SubmitButton>Добавить</SubmitButton>
      </ActionForm>
    </div>
    {!items.length && <Empty>Товаров пока нет.</Empty>}
    {items.length === 500 && <p className="text-sm text-muted">Показаны первые 500 товаров. Поиск и постраничная выдача пока не реализованы.</p>}
    <div className="space-y-3">
      {items.map(item => <details className="card" key={item.id}>
        <summary className="cursor-pointer">
          <strong>{item.name}</strong> · {item.sku}
          <div className="text-sm text-muted">Склад: {item.warehouse} · Магазин: {item.store} · Всего: {item.warehouse + item.store}</div>
        </summary>
        <ActionForm action={saveInventoryAction} className="mt-4 space-y-3">
          <input type="hidden" name="companyId" value={company.id} />
          <input type="hidden" name="sku" value={item.sku} />
          <input type="hidden" name="revision" value={item.revision} />
          <label className="block">Название<input className="input w-full" name="name" defaultValue={item.name} required maxLength={160} /></label>
          <div className="grid grid-cols-2 gap-3">
            <label>Склад<input className="input w-full" name="warehouse" type="number" min={0} max={10000000} step={1} defaultValue={item.warehouse} required /></label>
            <label>Магазин<input className="input w-full" name="store" type="number" min={0} max={10000000} step={1} defaultValue={item.store} required /></label>
          </div>
          <SubmitButton>Сохранить</SubmitButton>
        </ActionForm>
      </details>)}
    </div>
  </>;
}

import { and, asc, eq, gt, or, sql } from "drizzle-orm";
import Link from "next/link";
import { db, schema } from "@/server/db";
import { requireCompanyContext } from "@/components/app/data";
import { ActionForm } from "@/components/app/ActionForm";
import { SubmitButton } from "@/components/app/SubmitButton";
import { PageHeader, Empty } from "@/components/app/ui";
import { saveInventoryAction } from "./actions";

export const dynamic = "force-dynamic";
const PAGE_SIZE = 50;
export default async function InventoryPage({ searchParams }: { searchParams: Promise<{ q?: string | string[]; after?: string | string[] }> }) {
  const { company } = await requireCompanyContext();
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q.trim().slice(0, 100) : "";
  const after = typeof params.after === "string" ? params.after.slice(0, 100) : "";
  const rows = await db.select().from(schema.inventory)
    .where(and(
      eq(schema.inventory.companyId, company.id),
      q ? or(sql`strpos(lower(${schema.inventory.name}), lower(${q})) > 0`, sql`strpos(lower(${schema.inventory.sku}), lower(${q})) > 0`) : undefined,
      after ? gt(schema.inventory.sku, after) : undefined
    )).orderBy(asc(schema.inventory.sku)).limit(PAGE_SIZE + 1);
  const items = rows.slice(0, PAGE_SIZE);
  const nextParams = new URLSearchParams();
  if (q) nextParams.set("q", q);
  if (items.length) nextParams.set("after", items[items.length - 1].sku);
  const firstParams = new URLSearchParams();
  if (q) firstParams.set("q", q);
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
    <form action="/app/inventory" method="get" className="card mb-4 space-y-3">
      <label className="block">Поиск товара<input type="search" name="q" defaultValue={q} maxLength={100} placeholder="Название или артикул" className="input w-full" /></label>
      <div className="flex flex-wrap gap-3"><button className="btn-primary" type="submit">Найти</button><Link className="btn-ghost" href="/app/inventory">Сбросить</Link></div>
    </form>
    {!items.length && <Empty>{q || after ? "Товары не найдены." : "Товаров пока нет."}</Empty>}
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
    <nav aria-label="Страницы товаров" className="mt-4 flex flex-wrap gap-3">
      {after && <Link className="btn-ghost" href={q ? "/app/inventory?" + firstParams.toString() : "/app/inventory"}>К началу списка</Link>}
      {rows.length > PAGE_SIZE && <Link className="btn-primary" href={"/app/inventory?" + nextParams.toString()}>Следующие товары</Link>}
    </nav>
  </>;
}

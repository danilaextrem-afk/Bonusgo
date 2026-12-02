import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function AppGroupLayout({ children }: { children: ReactNode }) {
  return (
    <>
      {children}
      <footer aria-label="Инфо и документы" className="container-x flex flex-wrap gap-4 border-t border-line py-5 pb-28 text-sm text-muted lg:pb-6">
        <span className="font-semibold">Инфо</span>
        <Link className="underline" href="/ru/politika-konfidencialnosti">Политика конфиденциальности (РФ)</Link>
        <Link className="underline" href="/ru/usloviya">Пользовательское соглашение (РФ)</Link>
        <Link className="underline" href="/by/politika-konfidencialnosti">Политика (Беларусь)</Link>
        <Link className="underline" href="/by/usloviya">Соглашение (Беларусь)</Link>
      </footer>
    </>
  );
}

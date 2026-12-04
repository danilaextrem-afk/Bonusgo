import Link from "next/link";
import type { Metadata } from "next";
import type { ReactNode } from "react";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function AppGroupLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <nav aria-label="Документы" className="flex flex-wrap justify-center gap-x-5 gap-y-1 border-b border-line bg-surface px-4 py-2 text-sm text-muted">
        <Link className="hover:text-neon underline" href="/ru/politika-konfidencialnosti">Политика конфиденциальности</Link>
        <Link className="hover:text-neon underline" href="/ru/usloviya">Пользовательское соглашение</Link>
      </nav>
      {children}
    </>
  );
}

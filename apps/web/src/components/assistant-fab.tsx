"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/** Botão flutuante para o assistente, nas páginas com sessão (exceto a própria). */
export function AssistantFab() {
  const pathname = usePathname();
  if (pathname === "/assistente" || pathname.startsWith("/assistente/")) {
    return null;
  }

  return (
    <Link
      href="/assistente"
      aria-label="Abrir assistente"
      className="fixed bottom-5 right-4 z-30 flex min-h-12 items-center gap-2 rounded-full bg-brand px-4 py-3 font-semibold text-brand-ink shadow-[var(--shadow-card)] transition hover:bg-brand-strong focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 sm:bottom-6 sm:right-6"
    >
      <span aria-hidden="true" className="font-display text-lg leading-none">
        ?
      </span>
      <span className="text-sm">Assistente</span>
    </Link>
  );
}

"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { logout } from "@/lib/api";
import { leaveToLogin, resetSocket } from "@/lib/socket";
import { AssistantFab } from "@/components/assistant-fab";
import { AppHeader, cn, navLinkClass } from "@/components/ui";

const LINKS = [
  { href: "/games", label: "Jogos" },
  { href: "/groups", label: "Grupos" },
  { href: "/profile", label: "Perfil" },
  // No telemóvel não cabia (o "Sair" ia para uma 2.ª linha) e o botão flutuante
  // "Assistente" já está em todas as páginas: o link só aparece a partir de 640 px.
  { href: "/assistente", label: "Assistente", desktopOnly: true },
  { href: "/account", label: "Conta" },
];

/** O cn não resolve conflitos: troca-se o inline-flex em vez de lhe juntar "hidden". */
const desktopOnlyNavLinkClass = navLinkClass.replace("inline-flex", "hidden sm:inline-flex");

/** Barra de cima das páginas com sessão: Jogos, Grupos, Perfil, Assistente, Conta e Sair. */
export function AppNav() {
  const pathname = usePathname();

  async function onLogout() {
    await logout().catch(() => undefined);
    resetSocket();
    leaveToLogin();
  }

  return (
    <>
      <AppHeader>
        {LINKS.map((l) => {
          const active = pathname === l.href || pathname.startsWith(`${l.href}/`);
          return (
            <Link
              key={l.href}
              href={l.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                l.desktopOnly ? desktopOnlyNavLinkClass : navLinkClass,
                active && "bg-brand-soft text-brand-strong",
              )}
            >
              {l.label}
            </Link>
          );
        })}
        <button type="button" onClick={() => void onLogout()} className={navLinkClass}>
          Sair
        </button>
      </AppHeader>
      <AssistantFab />
    </>
  );
}

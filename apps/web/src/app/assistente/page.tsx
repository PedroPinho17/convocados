"use client";

import { AppNav } from "@/components/app-nav";
import { AssistantChat } from "@/components/assistant-chat";
import { Page } from "@/components/ui";

export default function AssistentePage() {
  return (
    <>
      <AppNav />
      <Page width="narrow">
        <h1 className="font-display text-2xl font-semibold tracking-tight sm:text-3xl">
          Assistente
        </h1>
        <p className="mt-1 text-sm text-muted">
          Pergunta ao Convocados — estatísticas, jogos, campos e rascunhos.
        </p>
        <div className="mt-6">
          <AssistantChat />
        </div>
      </Page>
    </>
  );
}

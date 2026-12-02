import { HttpException, HttpStatus, Injectable, Logger } from '@nestjs/common';
import type {
  AssistantAction,
  AssistantMessageInput,
  AssistantReplyDto,
} from '@convocados/shared';
import { AiService, type ChatMessage } from './ai.service.js';
import {
  ASSISTANT_TOOL_DEFS,
  AssistantTools,
} from './assistant-tools.js';

const MAX_TOOL_CALLS = 4;

const SYSTEM_PROMPT = `És o assistente "Pergunta ao Convocados" da app Convocados (organização de jogos amadores em Portugal).
Responde sempre em português de Portugal (pt-PT), em texto simples: sem markdown, sem asteriscos, sem listas numeradas ou com hífens decorativos, sem emojis.
Respostas curtas e amigáveis.
Nunca inventes dados: usa as ferramentas quando precisares de estatísticas, jogos, pagamentos, campos, melhor horário de um grupo ou rascunhos.
Nunca peças nem reveles emails, passwords, tokens ou dados privados de outros utilizadores.
Para o melhor dia/hora/campo de um grupo, usa get_group_best_slot com groupName = o nome do grupo que o utilizador disse (nunca inventes ids). Se não souberes o grupo, pergunta qual. Se enoughData for false, diz que ainda faltam jogos.
Para criar um jogo, usa draft_game. Quando o rascunho estiver pronto, diz exactamente: "Preparei o rascunho, confirma abaixo." Nunca digas para abrir a app, aprovar na app, ou ir a outro ecrã.
Se missingFields não estiver vazio, pergunta só esses campos, um de cada vez se forem vários.
Se uma ferramenta devolver forbidden/notFound, explica com delicadeza que não tens acesso.`;

/** Remove markdown residual do modelo (**, *, #, bullets, listas numeradas, emojis). */
export function stripMarkdown(text: string): string {
  return text
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^[-*]\s+/gm, '')
    .replace(/^\d+[.)]\s+/gm, '')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\p{Extended_Pictographic}/gu, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Evita emails no thread enviado ao modelo. */
export function scrubToolContent(value: unknown): string {
  return JSON.stringify(value).replace(
    /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g,
    '[redacted]',
  );
}

@Injectable()
export class AssistantService {
  private readonly logger = new Logger(AssistantService.name);

  constructor(
    private readonly ai: AiService,
    private readonly tools: AssistantTools,
  ) {}

  async ask(
    userId: string,
    messages: AssistantMessageInput[],
  ): Promise<AssistantReplyDto> {
    if (!this.ai.hasApiKey) {
      return {
        reply:
          'A IA não está ligada neste servidor. Podes criar o jogo no formulário Novo jogo.',
      };
    }

    const quota = await this.ai.tryConsume(userId);
    if (quota === null) {
      throw new HttpException(
        `Já usaste os ${this.ai.limit} pedidos de IA de hoje. Volta amanhã. Podes criar o jogo no formulário Novo jogo.`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const thread: ChatMessage[] = [
      { role: 'system', content: SYSTEM_PROMPT },
      ...messages.map((m) => ({
        role: m.role as 'user' | 'assistant',
        content: m.content,
      })),
    ];

    const actions: AssistantAction[] = [];
    let toolCalls = 0;

    try {
      while (toolCalls < MAX_TOOL_CALLS) {
        const result = await this.ai.complete({
          messages: thread,
          tools: ASSISTANT_TOOL_DEFS,
          toolChoice: 'auto',
          temperature: 0.3,
          json: false,
        });

        if (!result.toolCalls?.length) {
          const reply = stripMarkdown(
            result.content?.trim() ||
              'Não consegui responder. Tenta reformular a pergunta.',
          );
          return actions.length ? { reply, actions } : { reply };
        }

        thread.push({
          role: 'assistant',
          content: result.content,
          tool_calls: result.toolCalls,
        });

        for (const call of result.toolCalls) {
          if (toolCalls >= MAX_TOOL_CALLS) {
            thread.push({
              role: 'tool',
              tool_call_id: call.id,
              content: JSON.stringify({
                error: 'Limite de pesquisas atingido.',
              }),
            });
            continue;
          }

          toolCalls += 1;
          const name = call.function.name;
          let args: unknown = {};
          try {
            args = call.function.arguments
              ? JSON.parse(call.function.arguments)
              : {};
          } catch {
            args = {};
          }

          const ran = await this.tools.run(name, args, userId);
          if (ran.actions?.length) actions.push(...ran.actions);

          thread.push({
            role: 'tool',
            tool_call_id: call.id,
            content: scrubToolContent(ran.content),
          });
        }
      }

      // Limite de tools: uma última volta com tools presentes mas sem novas chamadas.
      const final = await this.ai.complete({
        messages: thread,
        tools: ASSISTANT_TOOL_DEFS,
        toolChoice: 'none',
        temperature: 0.3,
        json: false,
      });
      const reply = stripMarkdown(
        final.content?.trim() ||
          'Cheguei ao limite de pesquisas neste pedido. Diz-me o que queres saber a seguir.',
      );
      return actions.length ? { reply, actions } : { reply };
    } catch (err) {
      this.logger.warn(`assistant falhou: ${(err as Error).message}`);
      if (err instanceof HttpException) throw err;
      return {
        reply:
          'O assistente está indisponível de momento (erro no Groq). Tenta daqui a pouco.',
      };
    }
  }
}

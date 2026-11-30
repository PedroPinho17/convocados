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
Responde de forma curta e amigável.
Responde em português de Portugal (pt-PT), excepto se a última mensagem do utilizador estiver claramente em inglês — nesse caso responde em inglês.
Nunca inventes dados: usa as ferramentas quando precisares de estatísticas, jogos, pagamentos, campos ou rascunhos.
Nunca peças nem reveles emails, passwords, tokens ou dados privados de outros utilizadores.
Para criar um jogo, usa draft_game: isso só prepara um rascunho; o utilizador confirma na app.
Se uma ferramenta devolver forbidden/notFound, explica com delicadeza que não tens acesso.`;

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
          'A IA não está ligada neste servidor. Tenta mais tarde ou usa a app à mão.',
      };
    }

    const quota = await this.ai.tryConsume(userId);
    if (quota === null) {
      throw new HttpException(
        `Já usaste os ${this.ai.limit} pedidos de IA de hoje. Volta amanhã ou usa a app à mão.`,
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
          const reply =
            result.content?.trim() ||
            'Não consegui responder. Tenta reformular a pergunta.';
          return actions.length ? { reply, actions } : { reply };
        }

        thread.push({
          role: 'assistant',
          content: result.content,
          tool_calls: result.toolCalls,
        });

        for (const call of result.toolCalls) {
          if (toolCalls >= MAX_TOOL_CALLS) break;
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
            content: JSON.stringify(ran.content),
          });
        }
      }

      // Limite de tools: uma última volta sem ferramentas.
      const final = await this.ai.complete({
        messages: thread,
        temperature: 0.3,
        json: false,
      });
      const reply =
        final.content?.trim() ||
        'Cheguei ao limite de pesquisas neste pedido. Diz-me o que queres saber a seguir.';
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

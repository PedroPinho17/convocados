import { HttpException, HttpStatus } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { DataSource } from 'typeorm';
import type { Env } from '../config.js';
import { AiService, type ChatMessage } from './ai.service.js';
import {
  AssistantService,
  scrubToolContent,
  stripMarkdown,
} from './assistant.service.js';
import type { AssistantTools } from './assistant-tools.js';

describe('AssistantService agent loop', () => {
  afterEach(() => vi.restoreAllMocks());

  function makeAi() {
    const dataSource = {
      query: vi.fn(async () => [{ count: 1 }]),
    } as unknown as DataSource;
    const config = {
      get: (key: keyof Env) =>
        ({
          AI_DAILY_LIMIT: 10,
          GROQ_API_KEY: 'chave',
          GROQ_MODEL: 'llama-3.3-70b-versatile',
        })[key as string],
    } as unknown as ConfigService<Env, true>;
    return new AiService(dataSource, config);
  }

  function toolCall(id: string, name = 'get_my_stats') {
    return {
      id,
      type: 'function' as const,
      function: {
        name,
        arguments: JSON.stringify({ period: 'month' }),
      },
    };
  }

  it('executa um tool call e devolve a resposta final', async () => {
    const ai = makeAi();
    const run = vi.fn(async () => ({
      content: { gamesPlayed: 3, wins: 1, draws: 1, losses: 1 },
    }));
    const tools = { run } as unknown as AssistantTools;

    let round = 0;
    const complete = vi.spyOn(ai, 'complete').mockImplementation(async () => {
      round += 1;
      if (round === 1) {
        return {
          content: null,
          toolCalls: [toolCall('call_1')],
        };
      }
      return {
        content: 'Jogaste 3 jogos este mês: 1 vitória, 1 empate e 1 derrota.',
      };
    });

    const reply = await new AssistantService(ai, tools).ask('u1', [
      { role: 'user', content: 'Como estão as minhas estatísticas?' },
    ]);

    expect(run).toHaveBeenCalledWith('get_my_stats', { period: 'month' }, 'u1');
    expect(reply.reply).toMatch(/3 jogos/);
    expect(reply.actions).toBeUndefined();
    expect(complete).toHaveBeenCalledTimes(2);
  });

  it('propaga create_game_draft como action', async () => {
    const ai = makeAi();
    const draft = {
      title: 'Quinta',
      location: 'Pavilhão',
      startsAt: '2030-01-10T21:00:00.000Z',
    };
    const tools = {
      run: vi.fn(async () => ({
        content: { ok: true, draft },
        actions: [
          {
            type: 'create_game_draft' as const,
            payload: draft,
            missingFields: [],
          },
        ],
      })),
    } as unknown as AssistantTools;

    let round = 0;
    vi.spyOn(ai, 'complete').mockImplementation(async () => {
      round += 1;
      if (round === 1) {
        return {
          content: null,
          toolCalls: [
            {
              id: 'call_draft',
              type: 'function',
              function: {
                name: 'draft_game',
                arguments: JSON.stringify({
                  text: 'Quinta às 21h no pavilhão somos 10',
                }),
              },
            },
          ],
        };
      }
      return { content: 'Preparei o rascunho, confirma abaixo.' };
    });

    const reply = await new AssistantService(ai, tools).ask('u1', [
      { role: 'user', content: 'Cria um jogo para quinta às 21h no pavilhão' },
    ]);

    expect(reply.actions).toEqual([
      { type: 'create_game_draft', payload: draft, missingFields: [] },
    ]);
    expect(reply.reply).toBe('Preparei o rascunho, confirma abaixo.');
    expect(reply.reply).not.toMatch(/abr(e|ir) a app|na app/i);
  });

  it('limite de tools: 3+3 chamadas → 4 runs e cada tool_call tem resposta', async () => {
    const ai = makeAi();
    const run = vi.fn(async () => ({ content: { ok: true } }));
    const tools = { run } as unknown as AssistantTools;

    let round = 0;
    let finalThread: ChatMessage[] = [];
    const complete = vi.spyOn(ai, 'complete').mockImplementation(async (opts) => {
      round += 1;
      if (round === 1) {
        return {
          content: null,
          toolCalls: [toolCall('a1'), toolCall('a2'), toolCall('a3')],
        };
      }
      if (round === 2) {
        return {
          content: null,
          toolCalls: [toolCall('b1'), toolCall('b2'), toolCall('b3')],
        };
      }
      finalThread = opts.messages;
      expect(opts.toolChoice).toBe('none');
      expect(opts.tools).toBeTruthy();
      return { content: 'Cheguei ao limite de pesquisas neste pedido.' };
    });

    await new AssistantService(ai, tools).ask('u1', [
      { role: 'user', content: 'Várias pesquisas' },
    ]);

    expect(run).toHaveBeenCalledTimes(4);
    expect(complete).toHaveBeenCalledTimes(3);

    const assistantToolIds = finalThread
      .filter((m) => m.role === 'assistant' && m.tool_calls?.length)
      .flatMap((m) => m.tool_calls!.map((c) => c.id));
    const toolReplyIds = finalThread
      .filter((m) => m.role === 'tool')
      .map((m) => m.tool_call_id);
    expect(new Set(toolReplyIds)).toEqual(new Set(assistantToolIds));
    expect(assistantToolIds).toHaveLength(6);
  });

  it('quota esgotada → 429 e complete nunca é chamado', async () => {
    const ai = makeAi();
    vi.spyOn(ai, 'tryConsume').mockResolvedValue(null);
    const complete = vi.spyOn(ai, 'complete');
    const tools = { run: vi.fn() } as unknown as AssistantTools;

    await expect(
      new AssistantService(ai, tools).ask('u1', [
        { role: 'user', content: 'Olá' },
      ]),
    ).rejects.toMatchObject({
      status: HttpStatus.TOO_MANY_REQUESTS,
    });
    expect(complete).not.toHaveBeenCalled();
  });

  it('complete() a falhar → resposta indisponível', async () => {
    const ai = makeAi();
    vi.spyOn(ai, 'complete').mockRejectedValue(new Error('Groq down'));
    const tools = { run: vi.fn() } as unknown as AssistantTools;

    const reply = await new AssistantService(ai, tools).ask('u1', [
      { role: 'user', content: 'Olá' },
    ]);
    expect(reply.reply).toMatch(/indisponível/i);
  });

  it('o thread enviado a complete() não contém emails de tools', async () => {
    const ai = makeAi();
    const tools = {
      run: vi.fn(async () => ({
        content: { note: 'Contacta ana@example.com' },
      })),
    } as unknown as AssistantTools;

    let round = 0;
    let secondMessages: ChatMessage[] = [];
    vi.spyOn(ai, 'complete').mockImplementation(async (opts) => {
      round += 1;
      if (round === 1) {
        return { content: null, toolCalls: [toolCall('e1')] };
      }
      secondMessages = opts.messages;
      return { content: 'Sem emails.' };
    });

    await new AssistantService(ai, tools).ask('u1', [
      { role: 'user', content: 'Stats' },
    ]);

    const blob = JSON.stringify(secondMessages);
    expect(blob).not.toMatch(/@/);
    expect(blob).toContain('[redacted]');
  });
});

describe('stripMarkdown', () => {
  it('remove **, #, bullets, listas numeradas e emojis', () => {
    const raw = `**Olá**\n# Título\n- item\n1. primeiro\n2) segundo\n⚽ jogo`;
    const out = stripMarkdown(raw);
    expect(out).not.toMatch(/\*\*/);
    expect(out).not.toMatch(/^#/m);
    expect(out).not.toMatch(/^[-*]\s/m);
    expect(out).not.toMatch(/^\d+[.)]\s/m);
    expect(out).not.toMatch(/\p{Extended_Pictographic}/u);
    expect(out).toMatch(/Olá/);
    expect(out).toMatch(/Título/);
  });
});

describe('scrubToolContent', () => {
  it('redige emails', () => {
    expect(scrubToolContent({ email: 'a@b.co' })).toContain('[redacted]');
    expect(scrubToolContent({ email: 'a@b.co' })).not.toContain('@');
  });
});

describe('HttpException rethrow', () => {
  it('não engole 429 já lançado', async () => {
    const ai = {
      hasApiKey: true,
      limit: 10,
      tryConsume: vi.fn(async () => {
        throw new HttpException('limite', HttpStatus.TOO_MANY_REQUESTS);
      }),
    } as unknown as AiService;
    const tools = { run: vi.fn() } as unknown as AssistantTools;
    await expect(
      new AssistantService(ai, tools).ask('u1', [
        { role: 'user', content: 'x' },
      ]),
    ).rejects.toBeInstanceOf(HttpException);
  });
});

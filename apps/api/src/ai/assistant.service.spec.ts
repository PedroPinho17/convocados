import type { ConfigService } from '@nestjs/config';
import type { DataSource } from 'typeorm';
import type { Env } from '../config.js';
import { AiService } from './ai.service.js';
import { AssistantService } from './assistant.service.js';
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
          toolCalls: [
            {
              id: 'call_1',
              type: 'function',
              function: {
                name: 'get_my_stats',
                arguments: JSON.stringify({ period: 'month' }),
              },
            },
          ],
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
      return { content: 'Preparei o rascunho. Confirma na app para criar.' };
    });

    const reply = await new AssistantService(ai, tools).ask('u1', [
      { role: 'user', content: 'Cria um jogo para quinta às 21h no pavilhão' },
    ]);

    expect(reply.actions).toEqual([
      { type: 'create_game_draft', payload: draft, missingFields: [] },
    ]);
    expect(reply.reply).toMatch(/rascunho/i);
  });
});

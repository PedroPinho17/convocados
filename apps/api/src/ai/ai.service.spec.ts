import type { ConfigService } from '@nestjs/config';
import type { DataSource } from 'typeorm';
import type { Env } from '../config.js';
import { AiService } from './ai.service.js';

/** O caso sem chave não se testa no e2e (a chave é lida quando a app arranca). */
describe('AiService sem GROQ_API_KEY', () => {
  it('assertEnabled dá 503 amigável e tryConsume não gasta a quota', async () => {
    const queries: string[] = [];
    const dataSource = {
      query: vi.fn(async (sql: string) => {
        queries.push(sql);
        return [{ count: 4 }];
      }),
    } as unknown as DataSource;
    const config = {
      get: (key: keyof Env) =>
        ({ AI_DAILY_LIMIT: 10, GROQ_API_KEY: '', GROQ_MODEL: 'modelo' })[
          key as string
        ],
    } as unknown as ConfigService<Env, true>;
    const ai = new AiService(dataSource, config);

    expect(() => ai.assertEnabled()).toThrow(/IA não está ligada/);
    expect(await ai.tryConsume('u1')).toEqual({ remainingToday: 6 });
    expect(queries.every((q) => q.trim().startsWith('SELECT'))).toBe(true);
  });
});

describe('AiService: limite diário', () => {
  const LIMIT = 10;
  const config = {
    get: (key: keyof Env) =>
      ({ AI_DAILY_LIMIT: LIMIT, GROQ_API_KEY: 'chave', GROQ_MODEL: 'modelo' })[
        key as string
      ],
  } as unknown as ConfigService<Env, true>;

  /** Simula a tabela ai_usage com a mesma regra do SQL: só soma abaixo do limite. */
  function usageTable(start: number) {
    let count = start;
    const calls: { sql: string; params: unknown[] }[] = [];
    const dataSource = {
      query: vi.fn(async (sql: string, params: unknown[]) => {
        calls.push({ sql, params });
        const limit = params[2] as number;
        if (count >= limit) return [];
        count += 1;
        return [{ count }];
      }),
    } as unknown as DataSource;
    return { dataSource, calls, count: () => count };
  }

  it('abaixo do limite: conta o pedido e diz quantos sobram', async () => {
    const table = usageTable(3);

    const remaining = await new AiService(
      table.dataSource,
      config,
    ).consumeOrThrow('u1');

    expect(table.count()).toBe(4);
    expect(remaining).toBe(LIMIT - 4);
    // O limite vai para o SQL, que só soma enquanto o contador está abaixo dele.
    expect(table.calls[0]!.sql).toMatch(/WHERE "ai_usage"\."count" < \$3/);
    expect(table.calls[0]!.params[2]).toBe(LIMIT);
  });

  it('o 10.º pedido ainda passa; o 11.º é recusado (429) sem subir o contador', async () => {
    const table = usageTable(LIMIT - 1);
    const ai = new AiService(table.dataSource, config);

    expect(await ai.consumeOrThrow('u1')).toBe(0);
    expect(table.count()).toBe(LIMIT);

    for (let i = 0; i < 3; i++) {
      await expect(ai.consumeOrThrow('u1')).rejects.toMatchObject({
        status: 429,
        message: expect.stringContaining(`${LIMIT} pedidos de IA`),
      });
    }
    expect(table.count()).toBe(LIMIT);
  });
});

import { randomUUID } from 'node:crypto';
import { Test } from '@nestjs/testing';
import { INestApplication, StandardSchemaValidationPipe } from '@nestjs/common';
import { getDataSourceToken } from '@nestjs/typeorm';
import request from 'supertest';
import type { DataSource } from 'typeorm';
import { App } from 'supertest/types.js';
import type { CreateGameDraftAction } from '@convocados/shared';

const urlOf = (input: string | URL | Request) =>
  typeof input === 'string'
    ? input
    : input instanceof URL
      ? input.href
      : input.url;

process.env.GROQ_API_KEY = 'chave-de-teste';
process.env.AI_DAILY_LIMIT = '3';

type GroqCall = {
  body: { model: string; messages: { role: string; content: string }[] };
  auth: string;
};

/**
 * POST /ai/parse-game (texto → rascunho draft_game) com Groq simulado.
 */
describe('IA: parse-game (rascunho do assistente) (e2e)', () => {
  let app: INestApplication<App>;
  const server = () => app.getHttpServer();
  const realFetch = globalThis.fetch;

  let calls: GroqCall[] = [];
  let groq: { content?: string; status?: number } = {};

  beforeAll(async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      if (!urlOf(input).startsWith('https://api.groq.com/'))
        return realFetch(input, init);
      calls.push({
        body: JSON.parse(init?.body as string) as GroqCall['body'],
        auth: new Headers(init?.headers).get('authorization') ?? '',
      });
      if (groq.status)
        return new Response('erro do groq', { status: groq.status });
      return Response.json({
        choices: [{ message: { content: groq.content ?? '{}' } }],
      });
    });

    const { AppModule } = await import('./../src/app.module.js');
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(new StandardSchemaValidationPipe());
    await app.init();
  });

  beforeEach(() => {
    calls = [];
    groq = {};
  });

  afterAll(async () => {
    await app.close();
    vi.restoreAllMocks();
    delete process.env.GROQ_API_KEY;
    delete process.env.AI_DAILY_LIMIT;
  });

  async function user() {
    const res = await request(server())
      .post('/auth/mobile/register')
      .send({
        name: 'Org',
        email: `org-${randomUUID()}@test.local`,
        password: 'password-de-teste',
      })
      .expect(201);
    const token = res.body.token as string;
    const userId = res.body.user.id as string;
    const parse = (text: string) =>
      request(server())
        .post('/ai/parse-game')
        .set('Authorization', `Bearer ${token}`)
        .send({ text });
    return Object.assign(parse, { userId, token });
  }

  async function usedToday(userId: string): Promise<number> {
    const rows: { count: number }[] = await app
      .get<DataSource>(getDataSourceToken())
      .query(`SELECT "count" FROM "ai_usage" WHERE "userId" = $1`, [userId]);
    return rows[0]?.count ?? 0;
  }

  const TEXT = 'Quinta às 21h no pavilhão de Arrifana, somos 10, campo 30€';

  it('devolve create_game_draft a partir do texto', async () => {
    groq.content = JSON.stringify({
      title: 'Futebolada de quinta',
      location: 'Pavilhão de Arrifana',
      day: 'quinta',
      time: '21h',
      slots: 10,
      totalEuros: 30,
    });
    const parse = await user();
    const res = await parse(TEXT).expect(200);
    const body = res.body as CreateGameDraftAction;

    expect(body.type).toBe('create_game_draft');
    expect(body.payload.title).toMatch(/Futebolada|Futsal|Futebol/i);
    expect(body.payload.location).toBe('Pavilhão de Arrifana');
    expect(body.payload.slots).toBe(10);
    expect(body.payload.totalPriceCents).toBe(3000);
    expect(body.payload.startsAt).toMatch(/T\d{2}:00:00/);
    expect(body.missingFields).toEqual([]);
    // Limite 3 no e2e: depois deste pedido sobram 2.
    expect(res.headers['x-ai-remaining']).toBe('2');

    expect(calls).toHaveLength(1);
    expect(calls[0]!.auth).toBe('Bearer chave-de-teste');
    expect(calls[0]!.body.messages[0]!.content).toMatch(/NUNCA calcules datas/);
    expect(calls[0]!.body.messages[1]).toEqual({
      role: 'user',
      content: TEXT,
    });
  });

  it('Groq em baixo: 502 com mensagem clara, não um rascunho vazio', async () => {
    const parse = await user();
    groq.status = 503;
    const res = await parse(TEXT).expect(502);
    expect(res.body.message).toMatch(/IA falhou/);
  });

  it('grupo de outra pessoa: 403 sem gastar quota nem chamar o Groq', async () => {
    const owner = await user();
    const group = await request(server())
      .post('/groups')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ name: 'Malta de quinta', sport: 'football' })
      .expect(201);

    const outsider = await user();
    const send = (groupId: string) =>
      request(server())
        .post('/ai/parse-game')
        .set('Authorization', `Bearer ${outsider.token}`)
        .send({ text: TEXT, groupId });

    await send(group.body.id as string).expect(403);
    await send(randomUUID()).expect(404);
    expect(calls).toHaveLength(0);
    expect(await usedToday(outsider.userId)).toBe(0);
  });

  it('grupo de que sou membro fica no rascunho', async () => {
    groq.content = JSON.stringify({ location: 'X', day: 'sexta', time: '21h' });
    const owner = await user();
    const group = await request(server())
      .post('/groups')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ name: 'Malta de sexta', sport: 'football' })
      .expect(201);

    const res = await request(server())
      .post('/ai/parse-game')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ text: TEXT, groupId: group.body.id })
      .expect(200);
    const body = res.body as CreateGameDraftAction;
    expect(body.payload.groupId).toBe(group.body.id);
    expect(body.payload.groupName).toBe('Malta de sexta');
  });

  it('transcribe: áudio acima do limite → 413 em português, sem gastar quota', async () => {
    const owner = await user();
    const res = await request(server())
      .post('/ai/transcribe')
      .set('Authorization', `Bearer ${owner.token}`)
      .attach('audio', Buffer.alloc(3 * 1024 * 1024 + 1), {
        filename: 'grande.webm',
        contentType: 'audio/webm',
      })
      .expect(413);
    expect(res.body.message).toMatch(/demasiado grande/);
    expect(calls).toHaveLength(0);
    expect(await usedToday(owner.userId)).toBe(0);
  });

  it('limite diário: o 4.º pedido dá 429', async () => {
    groq.content = JSON.stringify({
      location: 'X',
      day: 'sexta',
      time: '21h',
      slots: 10,
    });
    const parse = await user();
    const results = await Promise.all(
      Array.from({ length: 6 }, () => parse(TEXT)),
    );
    const statuses = results.map((r) => r.status).sort((a, b) => a - b);
    expect(statuses).toEqual([200, 200, 200, 429, 429, 429]);
    expect(calls).toHaveLength(3);

    const blocked = results.find((r) => r.status === 429)!;
    expect(blocked.body.message).toContain('3 pedidos de IA');
    expect(await usedToday(parse.userId)).toBe(3);
  });

  it('valida o texto e exige sessão', async () => {
    const parse = await user();
    await parse('curta').expect(400);
    await parse('x'.repeat(4001)).expect(400);
    await request(server())
      .post('/ai/parse-game')
      .send({ text: TEXT })
      .expect(401);
    expect(calls).toHaveLength(0);
  });
});

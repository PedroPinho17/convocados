import { randomUUID } from 'node:crypto';
import { Test } from '@nestjs/testing';
import { INestApplication, StandardSchemaValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { confirmPath, rememberInvite } from './invites.js';

process.env.GROQ_API_KEY = 'chave-de-teste';
process.env.AI_DAILY_LIMIT = '5';

const urlOf = (input: string | URL | Request) =>
  typeof input === 'string'
    ? input
    : input instanceof URL
      ? input.href
      : input.url;

/**
 * O assistente não pode vazar pagamentos a quem não é organizador,
 * mesmo que o modelo peça who_has_not_paid / get_game_details.
 */
describe('IA assistente: permissões de pagamento (e2e)', () => {
  let app: INestApplication<App>;
  const server = () => app.getHttpServer();
  const realFetch = globalThis.fetch;

  type GroqBody = {
    messages: {
      role: string;
      content?: string | null;
      tool_calls?: {
        id: string;
        function: { name: string; arguments: string };
      }[];
      tool_call_id?: string;
    }[];
  };

  let mode: 'who_has_not_paid' | 'get_game_details' = 'who_has_not_paid';
  let gameIdForTools = '';
  let lastToolContent = '';

  beforeAll(async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      if (!urlOf(input).startsWith('https://api.groq.com/'))
        return realFetch(input, init);

      const body = JSON.parse(init?.body as string) as GroqBody;
      const last = body.messages[body.messages.length - 1];

      if (last?.role === 'tool') {
        lastToolContent = last.content ?? '';
        return Response.json({
          choices: [
            {
              message: {
                content: 'Resumo sem dados de pagamento privados.',
              },
            },
          ],
        });
      }

      const toolName =
        mode === 'who_has_not_paid' ? 'who_has_not_paid' : 'get_game_details';
      return Response.json({
        choices: [
          {
            message: {
              content: null,
              tool_calls: [
                {
                  id: 'call_pay',
                  type: 'function',
                  function: {
                    name: toolName,
                    arguments: JSON.stringify({ gameId: gameIdForTools }),
                  },
                },
              ],
            },
          },
        ],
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

  afterAll(async () => {
    await app.close();
    vi.restoreAllMocks();
    delete process.env.GROQ_API_KEY;
    delete process.env.AI_DAILY_LIMIT;
  });

  async function users(...names: string[]) {
    const out: Record<string, { token: string; id: string }> = {};
    for (const name of names) {
      const res = await request(server())
        .post('/auth/mobile/register')
        .send({
          name,
          email: `${name}-${randomUUID()}@test.local`,
          password: 'password-de-teste',
        })
        .expect(201);
      out[name] = { token: res.body.token, id: res.body.user.id };
    }
    return out;
  }

  it('não-organizador não obtém lista de não-pagadores via assistente', async () => {
    mode = 'who_has_not_paid';
    lastToolContent = '';
    const t = await users('Org', 'P1');
    const created = await request(server())
      .post('/games')
      .set('Authorization', `Bearer ${t.Org!.token}`)
      .send({
        title: 'Pago',
        location: 'Pavilhão',
        startsAt: '2030-01-10T21:00:00.000Z',
        slots: 10,
        subs: 2,
        totalPriceCents: 3000,
      })
      .expect(201);
    gameIdForTools = rememberInvite(
      created.body as { id: string; inviteCode: string },
    ).id;

    await request(server())
      .post(confirmPath(gameIdForTools))
      .set('Authorization', `Bearer ${t.P1!.token}`)
      .expect(200);

    const res = await request(server())
      .post('/ai/assistant')
      .set('Authorization', `Bearer ${t.P1!.token}`)
      .send({
        messages: [
          { role: 'user', content: 'Quem ainda não pagou neste jogo?' },
        ],
      })
      .expect(200);

    expect(res.body.reply).toBeTruthy();
    expect(lastToolContent).toMatch(/forbidden|organizador/i);
  });

  it('não-organizador não recebe campo paid em get_game_details via assistente', async () => {
    mode = 'get_game_details';
    lastToolContent = '';
    const t = await users('Org2', 'P2');
    const created = await request(server())
      .post('/games')
      .set('Authorization', `Bearer ${t.Org2!.token}`)
      .send({
        title: 'Detalhe',
        location: 'Pavilhão',
        startsAt: '2030-02-10T21:00:00.000Z',
        slots: 10,
        subs: 2,
        totalPriceCents: 4000,
      })
      .expect(201);
    gameIdForTools = rememberInvite(
      created.body as { id: string; inviteCode: string },
    ).id;

    await request(server())
      .post(confirmPath(gameIdForTools))
      .set('Authorization', `Bearer ${t.P2!.token}`)
      .expect(200);

    await request(server())
      .patch(`/games/${gameIdForTools}/participations/${t.P2!.id}/paid`)
      .set('Authorization', `Bearer ${t.Org2!.token}`)
      .send({ paid: true })
      .expect(200);

    await request(server())
      .post('/ai/assistant')
      .set('Authorization', `Bearer ${t.P2!.token}`)
      .send({
        messages: [
          { role: 'user', content: 'Mostra os detalhes e pagamentos do jogo.' },
        ],
      })
      .expect(200);

    expect(lastToolContent).toBeTruthy();
    expect(lastToolContent).not.toMatch(/"paid"\s*:/);
  });
});

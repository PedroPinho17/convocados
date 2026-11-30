import { randomUUID } from 'node:crypto';
import { Test } from '@nestjs/testing';
import { INestApplication, StandardSchemaValidationPipe } from '@nestjs/common';
import { getDataSourceToken } from '@nestjs/typeorm';
import request from 'supertest';
import type { DataSource } from 'typeorm';
import { App } from 'supertest/types.js';
import { confirmPath, rememberInvite } from './invites.js';

describe('rating Elo no resultado (e2e)', () => {
  let app: INestApplication<App>;
  const server = () => app.getHttpServer();

  beforeAll(async () => {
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

  const as = (u: { token: string }) => {
    const auth = (r: request.Test) =>
      r.set('Authorization', `Bearer ${u.token}`);
    return {
      post: (path: string) => auth(request(server()).post(path)),
      patch: (path: string) => auth(request(server()).patch(path)),
      get: (path: string) => auth(request(server()).get(path)),
    };
  };

  async function start(gameId: string) {
    await app
      .get<DataSource>(getDataSourceToken())
      .query(
        `UPDATE "games" SET "startsAt" = now() - interval '1 hour' WHERE "id" = $1`,
        [gameId],
      );
  }

  it('só o organizador actualiza ratings via resultado; histórico público', async () => {
    const t = await users('Org', 'P1', 'P2');
    const created = await as(t.Org!)
      .post('/games')
      .send({
        title: 'Futebolada Elo',
        location: 'Pavilhão',
        startsAt: '2030-01-10T21:00:00.000Z',
        slots: 10,
        subs: 2,
        totalPriceCents: 0,
        sport: 'football',
      })
      .expect(201);
    const game = rememberInvite({
      id: created.body.id as string,
      inviteCode: created.body.inviteCode as string,
    });

    await as(t.P1!).post(confirmPath(game.id)).expect(200);
    await as(t.P2!).post(confirmPath(game.id)).expect(200);

    await as(t.Org!)
      .post(`/games/${game.id}/teams`)
      .send({ teamCount: 2 })
      .expect(200);

    await start(game.id);

    await as(t.P1!)
      .patch(`/games/${game.id}/result`)
      .send({ scoreA: 2, scoreB: 1 })
      .expect(403);

    await as(t.Org!)
      .patch(`/games/${game.id}/result`)
      .send({ scoreA: 2, scoreB: 1 })
      .expect(200);

    const hist = await as(t.P1!)
      .get(`/users/${t.P1!.id}/rating-history?sport=football`)
      .expect(200);
    expect(hist.body.sport).toBe('football');
    expect(hist.body.history.length).toBeGreaterThanOrEqual(1);
    expect(hist.body.rating).not.toBe(1000);

    // Reaplicar o mesmo resultado não duplica jogos contados.
    await as(t.Org!)
      .patch(`/games/${game.id}/result`)
      .send({ scoreA: 2, scoreB: 1 })
      .expect(200);
    const again = await as(t.P1!)
      .get(`/users/${t.P1!.id}/rating-history?sport=football`)
      .expect(200);
    expect(again.body.gamesCounted).toBe(hist.body.gamesCounted);
    expect(again.body.history).toHaveLength(hist.body.history.length);
  });
});

import { randomUUID } from 'node:crypto';
import { Test } from '@nestjs/testing';
import { INestApplication, StandardSchemaValidationPipe } from '@nestjs/common';
import { getDataSourceToken } from '@nestjs/typeorm';
import request from 'supertest';
import type { DataSource } from 'typeorm';
import { App } from 'supertest/types.js';
import type { GroupBestSlotDto } from '@convocados/shared';

/**
 * GET /groups/:id/best-slot com dados reais: só membros, e só contam jogos passados,
 * não cancelados, do próprio grupo, e participações confirmadas.
 */
describe('melhor horário do grupo (e2e)', () => {
  let app: INestApplication<App>;
  const server = () => app.getHttpServer();
  const db = () => app.get<DataSource>(getDataSourceToken());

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

  type U = { token: string; id: string };

  async function user(name: string): Promise<U> {
    const res = await request(server())
      .post('/auth/mobile/register')
      .send({
        name,
        email: `${name}-${randomUUID()}@test.local`,
        password: 'password-de-teste',
      })
      .expect(201);
    return { token: res.body.token as string, id: res.body.user.id as string };
  }

  const get = (u: U, path: string) =>
    request(server()).get(path).set('Authorization', `Bearer ${u.token}`);

  async function group(owner: U, name: string): Promise<string> {
    const res = await request(server())
      .post('/groups')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ name, sport: 'football' })
      .expect(201);
    return res.body.id as string;
  }

  /**
   * Cria o jogo pela API (no futuro) e depois põe-lhe a data/estado do teste em SQL.
   * `players`: utilizadores confirmados; `extra`: participações que não contam.
   */
  async function game(
    owner: U,
    opts: {
      groupId: string | null;
      /** ISO, ou 'future' para daqui a 7 dias. */
      startsAt: string;
      status?: 'cancelled';
      players: U[];
      extra?: { user: U; status: 'waiting' | 'left' }[];
    },
  ): Promise<string> {
    const res = await request(server())
      .post('/games')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        title: 'Futebolada',
        location: 'Pavilhão',
        startsAt: '2030-01-10T21:00:00.000Z',
        slots: 4,
        subs: 1,
        totalPriceCents: 0,
        sport: 'football',
        groupId: opts.groupId,
      })
      .expect(201);
    const id = res.body.id as string;

    if (opts.startsAt === 'future') {
      await db().query(
        `UPDATE "games" SET "startsAt" = now() + interval '7 days' WHERE "id" = $1`,
        [id],
      );
    } else {
      await db().query(`UPDATE "games" SET "startsAt" = $2 WHERE "id" = $1`, [
        id,
        opts.startsAt,
      ]);
    }
    if (opts.status) {
      await db().query(`UPDATE "games" SET "status" = $2 WHERE "id" = $1`, [
        id,
        opts.status,
      ]);
    }

    const rows = [
      ...opts.players.map((u) => ({ user: u, status: 'confirmed' })),
      ...(opts.extra ?? []),
    ];
    for (const [i, r] of rows.entries()) {
      await db().query(
        `INSERT INTO "participations" ("gameId", "userId", "status", "position")
         VALUES ($1, $2, $3, $4)`,
        [id, r.user.id, r.status, i + 1],
      );
    }
    return id;
  }

  it('só membros: 403 para quem não é, 404 para um grupo que não existe', async () => {
    const owner = await user('Dono');
    const outsider = await user('Fora');
    const groupId = await group(owner, 'Malta privada');

    await get(outsider, `/groups/${groupId}/best-slot`).expect(403);
    await get(owner, `/groups/${randomUUID()}/best-slot`).expect(404);
    await get(owner, `/groups/${groupId}/best-slot`).expect(200);
  });

  it('melhor horário: só jogos passados, não cancelados, do grupo e confirmados', async () => {
    const org = await user('Org');
    const [p1, p2, p3, p4] = await Promise.all(
      ['P1', 'P2', 'P3', 'P4'].map((n) => user(n)),
    );
    const groupId = await group(org, 'Malta de quinta');

    // 3 quintas às 21:30 em Portugal (janeiro = UTC): 2 de 4 confirmados → 50%.
    // As participações em espera / que saíram não contam.
    for (const day of ['2026-01-08', '2026-01-15', '2026-01-22']) {
      await game(org, {
        groupId,
        startsAt: `${day}T21:30:00.000Z`,
        players: [p1!, p2!],
        extra:
          day === '2026-01-08'
            ? [
                { user: p3!, status: 'waiting' },
                { user: p4!, status: 'left' },
              ]
            : [],
      });
    }
    // Cancelados (sexta 21:00, cheios): se contassem, ganhavam.
    for (const day of ['2026-01-09', '2026-01-16']) {
      await game(org, {
        groupId,
        startsAt: `${day}T21:00:00.000Z`,
        status: 'cancelled',
        players: [p1!, p2!, p3!, p4!],
      });
    }
    // Futuros (cheios): ainda não aconteceram.
    for (let i = 0; i < 2; i++) {
      await game(org, { groupId, startsAt: 'future', players: [p1!, p2!, p3!, p4!] });
    }
    // Jogo sem grupo à mesma hora: não é deste grupo.
    await game(org, {
      groupId: null,
      startsAt: '2026-01-29T21:30:00.000Z',
      players: [p1!, p2!, p3!, p4!],
    });

    const res = await get(org, `/groups/${groupId}/best-slot`).expect(200);
    const body = res.body as GroupBestSlotDto;

    expect(body.enoughData).toBe(true);
    expect(body.gamesAnalyzed).toBe(3);
    expect(body.bestDayTime).toEqual({
      weekday: 4,
      hour: 21,
      minute: 30,
      label: 'Quinta-feira às 21:30',
      avgFillRate: 0.5,
      avgConfirmed: 2,
      gamesCount: 3,
    });
    expect(body.topSlots).toHaveLength(1);
    // Os jogos não tinham campo (venueId): não se inventa um.
    expect(body.bestVenue).toBeNull();
  });

  it('menos de 3 jogos: enoughData false e nada sugerido', async () => {
    const org = await user('Org2');
    const p1 = await user('Q1');
    const groupId = await group(org, 'Malta nova');
    for (const day of ['2026-01-08', '2026-01-15']) {
      await game(org, { groupId, startsAt: `${day}T21:00:00.000Z`, players: [p1] });
    }

    const res = await get(org, `/groups/${groupId}/best-slot`).expect(200);
    expect(res.body).toEqual({
      enoughData: false,
      gamesAnalyzed: 2,
      minGamesRequired: 3,
      bestDayTime: null,
      bestVenue: null,
      topSlots: [],
    });
  });
});

import { DataSource, EntityManager } from 'typeorm';
import { PlayerRating, RatingHistory, TeamAssignment } from '@convocados/db';
import { PlayerRatingsService } from './player-ratings.service.js';

describe('PlayerRatingsService', () => {
  function makeService() {
    const ratings = new Map<string, PlayerRating>();
    const history: RatingHistory[] = [];

    const ratingRepo = {
      find: async ({ where }: { where: { sport: string } }) =>
        [...ratings.values()].filter((r) => r.sport === where.sport),
      findOneBy: async (where: { userId: string; sport: string }) =>
        ratings.get(`${where.userId}:${where.sport}`) ?? null,
      create: (x: Partial<PlayerRating>) => ({ ...x }) as PlayerRating,
      save: async (row: PlayerRating) => {
        ratings.set(`${row.userId}:${row.sport}`, row);
        return row;
      },
    };

    const histRepo = {
      find: async ({ where }: { where: { gameId: string; sport?: string; userId?: string } }) =>
        history.filter((h) => {
          if (where.gameId && h.gameId !== where.gameId) return false;
          if (where.sport && h.sport !== where.sport) return false;
          if (where.userId && h.userId !== where.userId) return false;
          return true;
        }),
      create: (x: Partial<RatingHistory>) => ({ ...x }) as RatingHistory,
      save: async (row: RatingHistory) => {
        history.push(row);
        return row;
      },
      delete: async (where: { gameId: string; sport: string }) => {
        for (let i = history.length - 1; i >= 0; i--) {
          if (
            history[i]!.gameId === where.gameId &&
            history[i]!.sport === where.sport
          ) {
            history.splice(i, 1);
          }
        }
      },
    };

    const manager = {
      find: async (entity: unknown, opts: { where: { gameId: string } }) => {
        if (entity === TeamAssignment) {
          return [
            { gameId: opts.where.gameId, userId: 'a', team: 'A' },
            { gameId: opts.where.gameId, userId: 'b', team: 'B' },
          ] as TeamAssignment[];
        }
        return histRepo.find(opts as never);
      },
      getRepository: (entity: unknown) => {
        if (entity === RatingHistory) return histRepo;
        if (entity === PlayerRating) return ratingRepo;
        return ratingRepo;
      },
    } as unknown as EntityManager;

    const ds = {
      manager: {
        getRepository: (entity: never) => manager.getRepository(entity),
        findOneBy: ratingRepo.findOneBy,
        find: histRepo.find,
      },
    } as unknown as DataSource;

    return {
      service: new PlayerRatingsService(ds),
      manager,
      ratings,
      history,
    };
  }

  it('aplica Elo e, ao reeditar o mesmo resultado, fica idempotente', async () => {
    const { service, manager, ratings, history } = makeService();

    await service.applyGameResult(manager, {
      gameId: 'g1',
      sport: 'football',
      scoreA: 3,
      scoreB: 1,
    });
    expect(history).toHaveLength(2);
    expect(ratings.get('a:football')!.gamesCounted).toBe(1);
    expect(ratings.get('b:football')!.gamesCounted).toBe(1);
    expect(ratings.get('a:football')!.rating).toBeGreaterThan(1000);
    expect(ratings.get('b:football')!.rating).toBeLessThan(1000);
    const snapshotA = ratings.get('a:football')!.rating;
    const snapshotB = ratings.get('b:football')!.rating;

    await service.applyGameResult(manager, {
      gameId: 'g1',
      sport: 'football',
      scoreA: 3,
      scoreB: 1,
    });
    expect(history).toHaveLength(2);
    expect(ratings.get('a:football')!.rating).toBe(snapshotA);
    expect(ratings.get('b:football')!.rating).toBe(snapshotB);
    expect(ratings.get('a:football')!.gamesCounted).toBe(1);
  });

  it('mudar o resultado reverte e aplica deltas novos', async () => {
    const { service, manager, ratings } = makeService();

    await service.applyGameResult(manager, {
      gameId: 'g1',
      sport: 'football',
      scoreA: 1,
      scoreB: 0,
    });
    const afterWin = ratings.get('a:football')!.rating;

    await service.applyGameResult(manager, {
      gameId: 'g1',
      sport: 'football',
      scoreA: 0,
      scoreB: 1,
    });
    expect(ratings.get('a:football')!.rating).toBeLessThan(afterWin);
    expect(ratings.get('a:football')!.gamesCounted).toBe(1);
  });
});

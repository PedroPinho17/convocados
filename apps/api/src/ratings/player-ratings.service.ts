import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager, In } from 'typeorm';
import { PlayerRating, RatingHistory, TeamAssignment } from '@convocados/db';
import {
  ELO_DEFAULT,
  eloDelta,
  expectedScore,
  goalDiffMultiplier,
  type PlayerRatingHistoryDto,
} from '@convocados/shared';

@Injectable()
export class PlayerRatingsService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  /** Ratings actuais; ids sem linha ficam com 1000 / 0 jogos (não persistidos). */
  async getRatings(
    userIds: string[],
    sport: string,
    manager?: EntityManager,
  ): Promise<Map<string, { rating: number; gamesCounted: number }>> {
    const map = new Map<string, { rating: number; gamesCounted: number }>();
    if (userIds.length === 0) return map;
    const repo = (manager ?? this.dataSource.manager).getRepository(
      PlayerRating,
    );
    const rows = await repo.find({
      where: { userId: In(userIds), sport },
    });
    for (const row of rows) {
      map.set(row.userId, {
        rating: row.rating,
        gamesCounted: row.gamesCounted,
      });
    }
    for (const id of userIds) {
      if (!map.has(id)) {
        map.set(id, { rating: ELO_DEFAULT, gamesCounted: 0 });
      }
    }
    return map;
  }

  async history(
    userId: string,
    sport: string,
    limit = 50,
  ): Promise<PlayerRatingHistoryDto> {
    const manager = this.dataSource.manager;
    const current = await manager.findOneBy(PlayerRating, { userId, sport });
    const rows = await manager.find(RatingHistory, {
      where: { userId, sport },
      order: { createdAt: 'ASC' },
      take: limit,
    });
    return {
      sport,
      rating: current?.rating ?? ELO_DEFAULT,
      gamesCounted: current?.gamesCounted ?? 0,
      history: rows.map((r) => ({
        gameId: r.gameId,
        after: r.after,
        delta: r.delta,
        createdAt: r.createdAt.toISOString(),
      })),
    };
  }

  /**
   * Actualiza ratings A vs B dentro da transacção do resultado.
   * Idempotente: reverte histórico do mesmo jogo antes de aplicar o novo.
   */
  async applyGameResult(
    manager: EntityManager,
    opts: {
      gameId: string;
      sport: string;
      scoreA: number;
      scoreB: number;
    },
  ): Promise<void> {
    const assignments = await manager.find(TeamAssignment, {
      where: { gameId: opts.gameId },
    });
    const teamA = assignments
      .filter((a) => a.team === 'A')
      .map((a) => a.userId);
    const teamB = assignments
      .filter((a) => a.team === 'B')
      .map((a) => a.userId);
    if (teamA.length === 0 || teamB.length === 0) return;

    await this.revertGame(manager, opts.gameId, opts.sport);

    const allIds = [...teamA, ...teamB];
    const ratings = await this.getRatings(allIds, opts.sport, manager);
    const mean = (ids: string[]) =>
      ids.reduce((s, id) => s + (ratings.get(id)?.rating ?? ELO_DEFAULT), 0) /
      ids.length;

    const Ra = mean(teamA);
    const Rb = mean(teamB);
    const Ea = expectedScore(Ra, Rb);
    const Eb = expectedScore(Rb, Ra);
    const scoreA: 0 | 0.5 | 1 =
      opts.scoreA > opts.scoreB ? 1 : opts.scoreA < opts.scoreB ? 0 : 0.5;
    const scoreB: 0 | 0.5 | 1 =
      opts.scoreB > opts.scoreA ? 1 : opts.scoreB < opts.scoreA ? 0 : 0.5;
    const gMult = goalDiffMultiplier(opts.scoreA, opts.scoreB);

    const repo = manager.getRepository(PlayerRating);
    const histRepo = manager.getRepository(RatingHistory);

    const applySide = async (
      ids: string[],
      expected: number,
      score: 0 | 0.5 | 1,
    ) => {
      for (const userId of ids) {
        let row = await repo.findOneBy({ userId, sport: opts.sport });
        if (!row) {
          row = repo.create({
            userId,
            sport: opts.sport,
            rating: ELO_DEFAULT,
            gamesCounted: 0,
          });
        }
        const before = row.rating;
        const delta = eloDelta({
          expected,
          score,
          gamesCounted: row.gamesCounted,
          goalDiffMult: gMult,
        });
        const after = before + delta;
        row.rating = after;
        row.gamesCounted += 1;
        await repo.save(row);
        await histRepo.save(
          histRepo.create({
            userId,
            sport: opts.sport,
            gameId: opts.gameId,
            before,
            after,
            delta,
          }),
        );
      }
    };

    await applySide(teamA, Ea, scoreA);
    await applySide(teamB, Eb, scoreB);
  }

  /** Reverte deltas de um jogo (se existirem). */
  async revertGame(
    manager: EntityManager,
    gameId: string,
    sport: string,
  ): Promise<void> {
    const histRepo = manager.getRepository(RatingHistory);
    const rows = await histRepo.find({ where: { gameId, sport } });
    if (rows.length === 0) return;

    const ratingRepo = manager.getRepository(PlayerRating);
    for (const h of rows) {
      const row = await ratingRepo.findOneBy({
        userId: h.userId,
        sport: h.sport,
      });
      if (row) {
        row.rating = h.before;
        row.gamesCounted = Math.max(0, row.gamesCounted - 1);
        await ratingRepo.save(row);
      }
    }
    await histRepo.delete({ gameId, sport });
  }
}

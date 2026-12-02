import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import type { GroupBestSlotDto } from '@convocados/shared';
import { GroupsService } from './groups.service.js';
import {
  computeGroupBestSlot,
  type PastGroupGameRow,
} from './best-slot.js';

@Injectable()
export class BestSlotService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly groups: GroupsService,
  ) {}

  /**
   * Melhor dia/hora/campo do grupo a partir do histórico (sem LLM).
   * Só membros — `requireMine`.
   */
  async forGroup(
    groupId: string,
    userId: string,
    now = new Date(),
  ): Promise<GroupBestSlotDto> {
    await this.groups.requireMine(groupId, userId);
    const games = await this.loadPastGames(groupId, now);
    return computeGroupBestSlot(games);
  }

  private async loadPastGames(
    groupId: string,
    now: Date,
  ): Promise<PastGroupGameRow[]> {
    const rows: {
      id: string;
      startsAt: Date;
      slots: number;
      confirmed: string | number;
      venueId: string | null;
      venueName: string | null;
    }[] = await this.dataSource.query(
      `SELECT g."id", g."startsAt", g."slots", g."venueId", v."name" AS "venueName",
              (SELECT count(*)::int FROM "participations" p
                WHERE p."gameId" = g."id" AND p."status" = 'confirmed') AS confirmed
         FROM "games" g
         LEFT JOIN "venues" v ON v."id" = g."venueId"
        WHERE g."groupId" = $1
          AND g."status" <> 'cancelled'
          AND g."startsAt" < $2
        ORDER BY g."startsAt" DESC`,
      [groupId, now],
    );

    return rows.map((r) => ({
      id: r.id,
      startsAt: new Date(r.startsAt),
      slots: Number(r.slots),
      confirmed: Number(r.confirmed),
      venueId: r.venueId,
      venueName: r.venueName,
    }));
  }
}

import { ForbiddenException, NotFoundException } from '@nestjs/common';
import type { DataSource } from 'typeorm';
import { computeGroupBestSlot, type PastGroupGameRow } from './best-slot.js';
import { BestSlotService } from './best-slot.service.js';
import type { GroupsService } from './groups.service.js';

/** Quinta 21:00 Europe/Lisbon (WEST = UTC+1) → 20:00Z. */
const thu21 = (ymd: string) => new Date(`${ymd}T20:00:00.000Z`);
/** Sexta 21:00 Lisbon → 20:00Z. */
const fri21 = (ymd: string) => new Date(`${ymd}T20:00:00.000Z`);
/** Sábado 18:00 Lisbon → 17:00Z. */
const sat18 = (ymd: string) => new Date(`${ymd}T17:00:00.000Z`);

function game(
  partial: Partial<PastGroupGameRow> & {
    id: string;
    startsAt: Date;
  },
): PastGroupGameRow {
  return {
    slots: 10,
    confirmed: 8,
    venueId: null,
    venueName: null,
    ...partial,
  };
}

describe('computeGroupBestSlot', () => {
  it('< 3 jogos → enoughData false e campos a null', () => {
    const result = computeGroupBestSlot([
      game({ id: '1', startsAt: thu21('2025-06-05'), confirmed: 9 }),
      game({ id: '2', startsAt: thu21('2025-05-29'), confirmed: 8 }),
    ]);
    expect(result).toEqual({
      enoughData: false,
      gamesAnalyzed: 2,
      minGamesRequired: 3,
      bestDayTime: null,
      bestVenue: null,
      topSlots: [],
    });
  });

  it('ordena por taxa de ocupação, depois frequência e recência', () => {
    const venueA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const venueB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
    const result = computeGroupBestSlot([
      // Quinta 21h: fill 1.0, 1 jogo (recente)
      game({
        id: '1',
        startsAt: thu21('2025-06-05'),
        confirmed: 10,
        venueId: venueA,
        venueName: 'Campo A',
      }),
      // Sexta 21h: fill 0.9, 2 jogos
      game({
        id: '2',
        startsAt: fri21('2025-06-06'),
        confirmed: 9,
        venueId: venueB,
        venueName: 'Campo B',
      }),
      game({
        id: '3',
        startsAt: fri21('2025-05-30'),
        confirmed: 9,
        venueId: venueB,
        venueName: 'Campo B',
      }),
      // Sábado 18h: fill 0.5
      game({
        id: '4',
        startsAt: sat18('2025-06-07'),
        confirmed: 5,
        venueId: venueA,
        venueName: 'Campo A',
      }),
    ]);

    expect(result.enoughData).toBe(true);
    expect(result.gamesAnalyzed).toBe(4);
    expect(result.bestDayTime?.label).toBe('Quinta-feira às 21:00');
    expect(result.bestDayTime?.avgFillRate).toBe(1);
    expect(result.topSlots.map((s) => s.label)).toEqual([
      'Quinta-feira às 21:00',
      'Sexta-feira às 21:00',
      'Sábado às 18:00',
    ]);
    // Venue B: 2 jogos @ 0.9; Venue A: 1 @ 1.0 + 1 @ 0.5 → avg 0.75 → B wins on fill? 
    // A: (1+0.5)/2 = 0.75, B: 0.9 → B wins
    expect(result.bestVenue?.id).toBe(venueB);
    expect(result.bestVenue?.gamesCount).toBe(2);
  });

  it('converte weekday/hour em Europe/Lisbon (DST)', () => {
    // 2025-06-05 20:00Z = quinta 21:00 Lisbon (WEST)
    const result = computeGroupBestSlot([
      game({ id: '1', startsAt: new Date('2025-06-05T20:00:00.000Z'), confirmed: 10 }),
      game({ id: '2', startsAt: new Date('2025-05-29T20:00:00.000Z'), confirmed: 10 }),
      game({ id: '3', startsAt: new Date('2025-05-22T20:00:00.000Z'), confirmed: 10 }),
    ]);
    expect(result.bestDayTime).toMatchObject({
      weekday: 4,
      hour: 21,
      label: 'Quinta-feira às 21:00',
    });
  });

  it('empate de fill rate: ganha quem tem mais jogos', () => {
    const result = computeGroupBestSlot([
      game({ id: '1', startsAt: thu21('2025-06-05'), confirmed: 8 }),
      game({ id: '2', startsAt: fri21('2025-06-06'), confirmed: 8 }),
      game({ id: '3', startsAt: fri21('2025-05-30'), confirmed: 8 }),
    ]);
    expect(result.bestDayTime?.weekday).toBe(5); // sexta
    expect(result.bestDayTime?.gamesCount).toBe(2);
  });
});

describe('BestSlotService', () => {
  it('exige membro; 403/404 via requireMine', async () => {
    const requireMine = vi
      .fn()
      .mockRejectedValueOnce(new NotFoundException('Grupo não encontrado.'))
      .mockRejectedValueOnce(
        new ForbiddenException('Não és membro deste grupo.'),
      );
    const groups = { requireMine } as unknown as GroupsService;
    const query = vi.fn();
    const dataSource = { query } as unknown as DataSource;
    const service = new BestSlotService(dataSource, groups);

    await expect(
      service.forGroup('11111111-1111-4111-8111-111111111111', 'u1'),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(
      service.forGroup('11111111-1111-4111-8111-111111111111', 'u1'),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(query).not.toHaveBeenCalled();
  });

  it('ignora jogos cancelados (filtro SQL) e agrega o resto', async () => {
    const requireMine = vi.fn(async () => ({ id: 'g1' }));
    const query = vi.fn(async () => [
      {
        id: '1',
        startsAt: thu21('2025-06-05'),
        slots: 10,
        confirmed: 10,
        venueId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        venueName: 'Romariz',
      },
      {
        id: '2',
        startsAt: thu21('2025-05-29'),
        slots: 10,
        confirmed: 9,
        venueId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        venueName: 'Romariz',
      },
      {
        id: '3',
        startsAt: thu21('2025-05-22'),
        slots: 10,
        confirmed: 8,
        venueId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        venueName: 'Romariz',
      },
    ]);
    const service = new BestSlotService(
      { query } as unknown as DataSource,
      { requireMine } as unknown as GroupsService,
    );

    const result = await service.forGroup(
      '11111111-1111-4111-8111-111111111111',
      'u1',
      new Date('2025-06-10T12:00:00.000Z'),
    );

    expect(requireMine).toHaveBeenCalled();
    const first = query.mock.calls.at(0) as [string, unknown?] | undefined;
    expect(first?.[0]).toMatch(/status.*<>.*cancelled/);
    expect(first?.[0]).not.toMatch(/cancelled.*OR/i);
    expect(result.enoughData).toBe(true);
    expect(result.bestDayTime?.label).toBe('Quinta-feira às 21:00');
    expect(result.bestVenue?.name).toBe('Romariz');
  });
});

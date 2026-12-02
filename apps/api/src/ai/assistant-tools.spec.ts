import { ForbiddenException, NotFoundException } from '@nestjs/common';
import type { DataSource } from 'typeorm';
import {
  draftGameArgsSchema,
  findVenuesArgsSchema,
  getGameDetailsArgsSchema,
  getMyStatsArgsSchema,
  listMyGamesArgsSchema,
  whoHasNotPaidArgsSchema,
  AssistantTools,
} from './assistant-tools.js';
import type { ParticipationsService } from '../participations/participations.service.js';
import type { GamesService } from '../games/games.service.js';
import type { ProfilesService } from '../profiles/profiles.service.js';
import type { AttendanceService } from '../attendance/attendance.service.js';
import type { VenuesService } from '../venues/venues.service.js';
import type { BestSlotService } from '../groups/best-slot.service.js';
import type { GroupsService } from '../groups/groups.service.js';
import type { AiService } from './ai.service.js';

describe('assistant tool zod schemas', () => {
  it('get_my_stats: period válido ou default', () => {
    expect(getMyStatsArgsSchema.parse({}).period).toBe('month');
    expect(getMyStatsArgsSchema.parse({ period: 'week' }).period).toBe('week');
    expect(getMyStatsArgsSchema.safeParse({ period: 'decade' }).success).toBe(
      false,
    );
  });

  it('list_my_games: filter obrigatório e limit limitado', () => {
    expect(listMyGamesArgsSchema.safeParse({}).success).toBe(false);
    expect(
      listMyGamesArgsSchema.parse({ filter: 'upcoming', limit: 3 }),
    ).toEqual({ filter: 'upcoming', limit: 3 });
    expect(
      listMyGamesArgsSchema.safeParse({ filter: 'past', limit: 99 }).success,
    ).toBe(false);
  });

  it('get_game_details / who_has_not_paid: uuid', () => {
    const id = '11111111-1111-4111-8111-111111111111';
    expect(getGameDetailsArgsSchema.parse({ gameId: id }).gameId).toBe(id);
    expect(whoHasNotPaidArgsSchema.safeParse({ gameId: 'x' }).success).toBe(
      false,
    );
  });

  it('find_venues: query ou city', () => {
    expect(findVenuesArgsSchema.safeParse({}).success).toBe(false);
    expect(findVenuesArgsSchema.parse({ city: 'Porto' }).city).toBe('Porto');
    expect(findVenuesArgsSchema.parse({ query: 'pavilhão' }).query).toBe(
      'pavilhão',
    );
  });

  it('draft_game: text ou fields', () => {
    expect(draftGameArgsSchema.safeParse({}).success).toBe(false);
    expect(
      draftGameArgsSchema.parse({
        text: 'Quinta às 21h no pavilhão, somos 10',
      }).text,
    ).toMatch(/Quinta/);
    expect(
      draftGameArgsSchema.parse({ fields: { title: 'Jogo' } }).fields?.title,
    ).toBe('Jogo');
  });
});

describe('AssistantTools permissões', () => {
  const gameId = '11111111-1111-4111-8111-111111111111';
  const orgId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const playerId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

  function tools(detail: {
    organizerId: string;
    totalPriceCents: number;
    participations: {
      userId: string;
      userName: string;
      status: 'confirmed' | 'waiting';
      paid: boolean;
    }[];
  }) {
    const participations = {
      getDetailFor: vi.fn(async () => ({
        id: gameId,
        title: 'Futebolada',
        location: 'Pavilhão',
        startsAt: '2030-01-10T21:00:00.000Z',
        status: 'open',
        slots: 10,
        sport: 'football',
        scoreA: null,
        scoreB: null,
        summary: null,
        teams: [],
        ...detail,
      })),
    } as unknown as ParticipationsService;

    return new AssistantTools(
      { manager: {} } as unknown as DataSource,
      {} as GamesService,
      participations,
      {} as ProfilesService,
      {} as AttendanceService,
      {} as VenuesService,
      {} as GroupsService,
      {} as BestSlotService,
      {} as AiService,
    );
  }

  it('who_has_not_paid: organizador vê não-pagadores', async () => {
    const t = tools({
      organizerId: orgId,
      totalPriceCents: 3000,
      participations: [
        {
          userId: playerId,
          userName: 'Ana',
          status: 'confirmed',
          paid: false,
        },
        {
          userId: orgId,
          userName: 'Org',
          status: 'confirmed',
          paid: true,
        },
      ],
    });
    const result = await t.whoHasNotPaid(orgId, gameId);
    expect(result).toEqual({
      unpaid: [{ name: 'Ana' }],
      totalPriceCents: 3000,
    });
  });

  it('who_has_not_paid: não-organizador é Forbidden', async () => {
    const t = tools({
      organizerId: orgId,
      totalPriceCents: 3000,
      participations: [
        {
          userId: playerId,
          userName: 'Ana',
          status: 'confirmed',
          paid: false,
        },
      ],
    });
    await expect(t.whoHasNotPaid(playerId, gameId)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('get_game_details: pagamentos só para o organizador', async () => {
    const detail = {
      organizerId: orgId,
      totalPriceCents: 3000,
      participations: [
        {
          userId: playerId,
          userName: 'Ana',
          status: 'confirmed' as const,
          paid: false,
        },
      ],
    };
    const asOrg = await tools(detail).getGameDetails(orgId, gameId);
    expect(asOrg.players[0]).toMatchObject({ name: 'Ana', paid: false });

    const asPlayer = await tools(detail).getGameDetails(playerId, gameId);
    expect(asPlayer.players[0]).toEqual({
      name: 'Ana',
      status: 'confirmed',
    });
    expect(asPlayer.players[0]).not.toHaveProperty('paid');
  });

  it('run: who_has_not_paid devolve forbidden no content (não rebenta o loop)', async () => {
    const t = tools({
      organizerId: orgId,
      totalPriceCents: 3000,
      participations: [],
    });
    const result = await t.run(
      'who_has_not_paid',
      { gameId },
      playerId,
    );
    expect(result.content).toMatchObject({ forbidden: true });
  });
});

describe('AssistantTools: get_group_best_slot', () => {
  const groupId = '11111111-1111-4111-8111-111111111111';
  const userId = '22222222-2222-4222-8222-222222222222';
  const result = {
    enoughData: true,
    gamesAnalyzed: 4,
    minGamesRequired: 3,
    bestDayTime: null,
    bestVenue: null,
    topSlots: [],
  };

  function tools(forGroup: (id: string, user: string) => Promise<unknown>) {
    const listMine = vi.fn(async () => [
        { id: groupId, name: 'Malta de Quinta' },
      { id: '33333333-3333-4333-8333-333333333333', name: 'Outro grupo' },
    ]);
    const forGroupMock = vi.fn(forGroup);
    const groups = { listMine } as unknown as GroupsService;
    const bestSlot = { forGroup: forGroupMock } as unknown as BestSlotService;
    const t = new AssistantTools(
      { manager: {} } as unknown as DataSource,
      {} as GamesService,
      {} as ParticipationsService,
      {} as ProfilesService,
      {} as AttendanceService,
      {} as VenuesService,
      groups,
      bestSlot,
      {} as AiService,
    );
    return { t, listMine, forGroup: forGroupMock };
  }

  it('pelo nome (sem acentos nem maiúsculas): resolve só nos meus grupos', async () => {
    const { t, forGroup } = tools(async () => result);
    const out = await t.run('get_group_best_slot', { groupName: 'malta de quinta' }, userId);
    expect(forGroup).toHaveBeenCalledWith(groupId, userId, expect.any(Date));
    expect(out.content).toEqual(result);
  });

  it('pelo id: passa direto ao serviço (que verifica a pertença)', async () => {
    const { t, listMine, forGroup } = tools(async () => result);
    await t.run('get_group_best_slot', { groupId }, userId);
    expect(forGroup).toHaveBeenCalledWith(groupId, userId, expect.any(Date));
    expect(listMine).not.toHaveBeenCalled();
  });

  it('nome desconhecido: notFound sem chamar o serviço', async () => {
    const { t, forGroup } = tools(async () => result);
    const out = await t.run('get_group_best_slot', { groupName: 'Grupo dos outros' }, userId);
    expect(out.content).toEqual({
      notFound: true,
      error: 'Não encontrei esse grupo entre os teus.',
    });
    expect(forGroup).not.toHaveBeenCalled();
  });

  it('sem nome nem id: argumentos inválidos', async () => {
    const { t } = tools(async () => result);
    const out = await t.run('get_group_best_slot', {}, userId);
    expect(out.content).toMatchObject({ error: 'Argumentos inválidos.' });
  });

  it('não membro (ForbiddenException) → forbidden', async () => {
    const { t } = tools(async () => {
      throw new ForbiddenException('Não és membro deste grupo.');
    });
    const out = await t.run('get_group_best_slot', { groupId }, userId);
    expect(out.content).toEqual({ error: 'Não és membro deste grupo.', forbidden: true });
  });

  it('grupo inexistente (NotFoundException) → notFound', async () => {
    const { t } = tools(async () => {
      throw new NotFoundException('Grupo não encontrado.');
    });
    const out = await t.run('get_group_best_slot', { groupId }, userId);
    expect(out.content).toEqual({ error: 'Grupo não encontrado.', notFound: true });
  });
});

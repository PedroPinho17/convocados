import { ForbiddenException } from '@nestjs/common';
import type { DataSource } from 'typeorm';
import type { AiService } from './ai.service.js';
import { AssistantTools } from './assistant-tools.js';
import type { GamesService } from '../games/games.service.js';
import type { ParticipationsService } from '../participations/participations.service.js';
import type { ProfilesService } from '../profiles/profiles.service.js';
import type { AttendanceService } from '../attendance/attendance.service.js';
import type { VenuesService } from '../venues/venues.service.js';
import type { GroupsService } from '../groups/groups.service.js';

/** Segunda-feira 2 Jun 2025 10:00 Europe/Lisbon (hora de verão). */
const MON = new Date('2025-06-02T09:00:00.000Z');

describe('parse-game via AssistantTools.draftFromText', () => {
  afterEach(() => vi.restoreAllMocks());

  function makeTools(opts: {
    chat?: (args: { user: string }) => Promise<string>;
    venues?: { id: string; name: string; city: string | null }[];
    groups?: { id: string; name: string }[];
    assertMember?: (groupId: string, userId: string) => Promise<unknown>;
    pastGames?: {
      startsAt: string;
      status: string;
      sport: string;
      subs: number;
      totalPriceCents: number;
    }[];
  }) {
    const chat = vi.fn(async (args: { user: string }) => {
      if (opts.chat) return opts.chat(args);
      return '{}';
    });
    const ai = {
      hasApiKey: true,
      chat,
    } as unknown as AiService;

    const searchVenues = vi.fn(async () => opts.venues ?? []);
    const venues = {
      search: searchVenues,
    } as unknown as VenuesService;

    const groups = {
      listMine: vi.fn(async () => opts.groups ?? []),
      assertMember:
        opts.assertMember ??
        vi.fn(async () => 'member'),
    } as unknown as GroupsService;

    const games = {
      listMine: vi.fn(async () => opts.pastGames ?? []),
    } as unknown as GamesService;

    const tools = new AssistantTools(
      { manager: {} } as unknown as DataSource,
      games,
      {} as ParticipationsService,
      {} as ProfilesService,
      {} as AttendanceService,
      venues,
      groups,
      ai,
    );

    return { tools, chat, venues, groups, searchVenues };
  }

  it('frase completa: preenche rascunho com sábado às 21h', async () => {
    const { tools, chat, searchVenues } = makeTools({
      chat: async () =>
        JSON.stringify({
          sport: 'football',
          location: 'Romariz',
          day: 'sábado',
          time: '21h',
          slots: 10,
          subs: 2,
          totalEuros: 30,
        }),
      venues: [
        {
          id: '11111111-1111-4111-8111-111111111111',
          name: 'Campo de Romariz',
          city: 'Santa Maria da Feira',
        },
      ],
    });

    const action = await tools.draftFromText(
      'u1',
      {
        text: 'Marca um jogo sábado às 21h no Romariz, somos 10, campo 30 euros',
      },
      MON,
    );

    expect(chat).toHaveBeenCalled();
    expect(searchVenues).toHaveBeenCalledWith(
      expect.objectContaining({ q: 'Romariz' }),
    );
    expect(action.type).toBe('create_game_draft');
    expect(action.missingFields).toEqual([]);
    expect(action.payload.location).toBe('Romariz');
    expect(action.payload.slots).toBe(10);
    expect(action.payload.totalPriceCents).toBe(3000);
    expect(action.payload.venueId).toBe(
      '11111111-1111-4111-8111-111111111111',
    );
    // Sábado 7 Jun 2025 21:00 Lisbon (WEST = UTC+1) → 20:00Z
    expect(action.payload.startsAt).toBe('2025-06-07T20:00:00.000Z');
  });

  it('campos em falta ficam vazios (não inventa)', async () => {
    const { tools } = makeTools({
      chat: async () =>
        JSON.stringify({
          day: 'sexta',
          time: '21h',
        }),
    });

    const action = await tools.draftFromText(
      'u1',
      { text: 'Jogo sexta às 21h' },
      MON,
    );

    expect(action.payload.startsAt).toBeTruthy();
    expect(action.payload.location).toBeUndefined();
    expect(action.payload.slots).toBeUndefined();
    expect(action.missingFields).toEqual(
      expect.arrayContaining(['location', 'slots']),
    );
  });

  it('data relativa sábado às 21h (Europe/Lisbon)', async () => {
    const { tools } = makeTools({
      chat: async () =>
        JSON.stringify({
          location: 'Pavilhão',
          day: 'sábado',
          time: '21h',
          slots: 10,
        }),
    });

    const action = await tools.draftFromText(
      'u1',
      { text: 'sábado às 21h no pavilhão somos 10' },
      MON,
    );

    expect(action.payload.startsAt).toBe('2025-06-07T20:00:00.000Z');
  });

  it('vários campos possíveis → needsVenue + venueOptions', async () => {
    const { tools } = makeTools({
      chat: async () =>
        JSON.stringify({
          location: 'Arrifana',
          day: 'amanhã',
          time: '21h',
          slots: 10,
        }),
      venues: [
        {
          id: '11111111-1111-4111-8111-111111111111',
          name: 'Pavilhão A',
          city: 'Arrifana',
        },
        {
          id: '22222222-2222-4222-8222-222222222222',
          name: 'Pavilhão B',
          city: 'Arrifana',
        },
      ],
    });

    const action = await tools.draftFromText(
      'u1',
      { text: 'Amanhã 21h em Arrifana, 10 jogadores' },
      MON,
    );

    expect(action.needsVenue).toBe(true);
    expect(action.venueOptions).toHaveLength(2);
    expect(action.payload.venueId).toBeNull();
  });

  it('grupo a que o utilizador não tem acesso → ForbiddenException', async () => {
    const foreign = '33333333-3333-4333-8333-333333333333';
    const assertMember = vi.fn(async () => {
      throw new ForbiddenException('Não és membro deste grupo.');
    });
    const { tools } = makeTools({
      chat: async () => JSON.stringify({ day: 'sexta', time: '21h', slots: 10 }),
      assertMember,
    });

    await expect(
      tools.draftFromText(
        'u1',
        { text: 'Jogo sexta às 21h somos 10 no pavilhão', groupId: foreign },
        MON,
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);

    expect(assertMember).toHaveBeenCalledWith(foreign, 'u1');
  });
});

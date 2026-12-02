import {
  ForbiddenException,
  HttpException,
  HttpStatus,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { z } from 'zod';
import {
  SPORTS,
  formatPlayerGameResult,
  type AssistantAction,
  type CreateGameDraftAction,
  type Sport,
  type VenueSearchQuery,
} from '@convocados/shared';
import { Participation, TeamAssignment } from '@convocados/db';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, In } from 'typeorm';
import { Injectable } from '@nestjs/common';
import { GamesService } from '../games/games.service.js';
import { ParticipationsService } from '../participations/participations.service.js';
import { ProfilesService } from '../profiles/profiles.service.js';
import { AttendanceService } from '../attendance/attendance.service.js';
import { VenuesService } from '../venues/venues.service.js';
import { BestSlotService } from '../groups/best-slot.service.js';
import { GroupsService } from '../groups/groups.service.js';
import { AiService } from './ai.service.js';
import {
  buildAssistantDraft,
  buildDraftExtractPrompt,
  draftGameFieldsSchema,
} from './assistant-draft.js';
import { foldPt } from './resolve-when.js';

export const getMyStatsArgsSchema = z.object({
  period: z.enum(['week', 'month', 'year', 'all']).default('month'),
});

export const listMyGamesArgsSchema = z.object({
  filter: z.enum(['upcoming', 'past']),
  limit: z.coerce.number().int().min(1).max(20).default(5),
});

export const getGameDetailsArgsSchema = z.object({
  gameId: z.string().uuid(),
});

export const whoHasNotPaidArgsSchema = z.object({
  gameId: z.string().uuid(),
});

export const findVenuesArgsSchema = z
  .object({
    query: z.string().trim().min(1).max(80).optional(),
    city: z.string().trim().min(1).max(80).optional(),
  })
  .refine((v) => Boolean(v.query || v.city), {
    message: 'Indica query ou city.',
  });

export const draftGameArgsSchema = z
  .object({
    text: z.string().trim().min(10).max(4000).optional(),
    fields: draftGameFieldsSchema.optional(),
  })
  .refine((v) => Boolean(v.text || v.fields), {
    message: 'Indica text ou fields.',
  });

export const getGroupBestSlotArgsSchema = z
  .object({
    groupName: z.string().trim().min(1).max(80).optional(),
    groupId: z.string().uuid().optional(),
  })
  .refine((a) => a.groupName || a.groupId, {
    message: 'Indica groupName ou groupId.',
  });

export const TOOL_ARG_SCHEMAS = {
  get_my_stats: getMyStatsArgsSchema,
  list_my_games: listMyGamesArgsSchema,
  get_game_details: getGameDetailsArgsSchema,
  who_has_not_paid: whoHasNotPaidArgsSchema,
  find_venues: findVenuesArgsSchema,
  draft_game: draftGameArgsSchema,
  get_group_best_slot: getGroupBestSlotArgsSchema,
} as const;

export type ToolName = keyof typeof TOOL_ARG_SCHEMAS;

/** Definições OpenAI-compatible para o Groq (function calling). */
export const ASSISTANT_TOOL_DEFS = [
  {
    type: 'function' as const,
    function: {
      name: 'get_my_stats',
      description:
        'Estatísticas do utilizador atual: jogos, vitórias/empates/derrotas, golos da equipa e taxa de presença.',
      parameters: {
        type: 'object',
        properties: {
          period: {
            type: 'string',
            enum: ['week', 'month', 'year', 'all'],
            description: 'Janela temporal. Por defeito month.',
          },
        },
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'list_my_games',
      description: 'Lista jogos do utilizador (próximos ou passados).',
      parameters: {
        type: 'object',
        properties: {
          filter: { type: 'string', enum: ['upcoming', 'past'] },
          limit: { type: 'integer', minimum: 1, maximum: 20 },
        },
        required: ['filter'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'get_game_details',
      description:
        'Detalhe de um jogo a que o utilizador tem acesso: jogadores, equipas, resultado. Pagamentos só se for organizador.',
      parameters: {
        type: 'object',
        properties: { gameId: { type: 'string', format: 'uuid' } },
        required: ['gameId'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'who_has_not_paid',
      description:
        'Quem ainda não pagou num jogo. Só o organizador pode usar.',
      parameters: {
        type: 'object',
        properties: { gameId: { type: 'string', format: 'uuid' } },
        required: ['gameId'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'find_venues',
      description: 'Procura campos/pavilhões por texto ou cidade.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string' },
          city: { type: 'string' },
        },
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'draft_game',
      description:
        'Prepara um rascunho de jogo a partir de texto ou campos. Nunca cria o jogo; o cliente confirma. Nunca envies startsAt nem datas de calendário.',
      parameters: {
        type: 'object',
        properties: {
          text: {
            type: 'string',
            description: 'Pedido do utilizador em linguagem natural.',
          },
          fields: {
            type: 'object',
            description:
              'Campos estruturados. Sem startsAt: usa day/time relativos.',
            properties: {
              title: { type: 'string' },
              location: { type: 'string' },
              day: {
                type: 'string',
                description:
                  "Expressão relativa como 'sexta', 'amanhã', 'próxima quinta' — nunca uma data AAAA-MM-DD.",
              },
              time: {
                type: 'string',
                description: "Hora relativa como '21h', '21:00', '9h da noite'.",
              },
              slots: { type: 'integer' },
              subs: { type: 'integer' },
              totalEuros: { type: 'number' },
              sport: {
                type: 'string',
                enum: [
                  'football',
                  'futsal',
                  'padel',
                  'tennis',
                  'basketball',
                  'volleyball',
                  'other',
                ],
              },
              groupName: { type: 'string' },
            },
          },
        },
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'get_group_best_slot',
      description:
        'Melhor dia, hora e campo de um grupo com base no histórico de jogos (taxa de ocupação). Usa groupName com o nome do grupo que o utilizador disse (ex.: "Malta de quinta"); só procura nos grupos de que é membro. Não inventa dados se houver poucos jogos.',
      parameters: {
        type: 'object',
        properties: {
          groupName: {
            type: 'string',
            description: 'Nome do grupo, como o utilizador o escreveu.',
          },
          groupId: {
            type: 'string',
            format: 'uuid',
            description: 'Só se já tiveres o id exato do grupo; nunca inventes.',
          },
        },
      },
    },
  },
];

export type ToolRunResult = {
  /** JSON-serializable payload for the LLM (no emails / secrets). */
  content: unknown;
  actions?: AssistantAction[];
};

const periodStart = (period: 'week' | 'month' | 'year' | 'all', now: Date) => {
  if (period === 'all') return null;
  const d = new Date(now);
  if (period === 'week') d.setUTCDate(d.getUTCDate() - 7);
  else if (period === 'month') d.setUTCDate(d.getUTCDate() - 30);
  else d.setUTCFullYear(d.getUTCFullYear() - 1);
  return d;
};

@Injectable()
export class AssistantTools {
  private readonly logger = new Logger(AssistantTools.name);

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly games: GamesService,
    private readonly participations: ParticipationsService,
    private readonly profiles: ProfilesService,
    private readonly attendance: AttendanceService,
    private readonly venues: VenuesService,
    private readonly groups: GroupsService,
    private readonly bestSlot: BestSlotService,
    private readonly ai: AiService,
  ) {}

  async run(
    name: string,
    rawArgs: unknown,
    userId: string,
    now = new Date(),
  ): Promise<ToolRunResult> {
    const started = Date.now();
    try {
      if (!(name in TOOL_ARG_SCHEMAS)) {
        return { content: { error: `Ferramenta desconhecida: ${name}` } };
      }
      const tool = name as ToolName;
      const parsed = TOOL_ARG_SCHEMAS[tool].safeParse(rawArgs ?? {});
      if (!parsed.success) {
        return {
          content: {
            error: 'Argumentos inválidos.',
            details: parsed.error.issues.map((i) => i.message),
          },
        };
      }

      switch (tool) {
        case 'get_my_stats':
          return {
            content: await this.getMyStats(
              userId,
              parsed.data as z.infer<typeof getMyStatsArgsSchema>,
              now,
            ),
          };
        case 'list_my_games':
          return {
            content: await this.listMyGames(
              userId,
              parsed.data as z.infer<typeof listMyGamesArgsSchema>,
              now,
            ),
          };
        case 'get_game_details':
          return {
            content: await this.getGameDetails(
              userId,
              (parsed.data as z.infer<typeof getGameDetailsArgsSchema>).gameId,
            ),
          };
        case 'who_has_not_paid':
          return {
            content: await this.whoHasNotPaid(
              userId,
              (parsed.data as z.infer<typeof whoHasNotPaidArgsSchema>).gameId,
            ),
          };
        case 'find_venues':
          return {
            content: await this.findVenues(
              parsed.data as z.infer<typeof findVenuesArgsSchema>,
            ),
          };
        case 'draft_game':
          // await: senão um erro escapa ao catch abaixo (forbidden / notFound).
          return await this.draftGame(
            parsed.data as z.infer<typeof draftGameArgsSchema>,
            userId,
            now,
          );
        case 'get_group_best_slot':
          return await this.groupBestSlot(
            parsed.data as z.infer<typeof getGroupBestSlotArgsSchema>,
            userId,
            now,
          );
      }
    } catch (err) {
      if (err instanceof ForbiddenException) {
        return { content: { error: err.message, forbidden: true } };
      }
      if (err instanceof NotFoundException) {
        return { content: { error: err.message, notFound: true } };
      }
      this.logger.warn(
        `tool ${name} falhou: ${(err as Error).message} (${Date.now() - started}ms)`,
      );
      return { content: { error: 'Não foi possível obter esses dados.' } };
    } finally {
      this.logger.log(`tool=${name} latencyMs=${Date.now() - started}`);
    }
  }

  /** Exposto para testes unitários das regras de pagamento. */
  async whoHasNotPaid(userId: string, gameId: string) {
    const detail = await this.participations.getDetailFor(gameId, userId);
    if (detail.organizerId !== userId) {
      throw new ForbiddenException(
        'Só o organizador pode ver quem ainda não pagou.',
      );
    }
    if (detail.totalPriceCents <= 0) {
      return { unpaid: [], note: 'Este jogo não tem custo.' };
    }
    const unpaid = detail.participations
      .filter((p) => p.status === 'confirmed' && !p.paid)
      .map((p) => ({ name: p.userName }));
    return { unpaid, totalPriceCents: detail.totalPriceCents };
  }

  /** Exposto para testes: pagamentos só para o organizador. */
  async getGameDetails(userId: string, gameId: string) {
    const detail = await this.participations.getDetailFor(gameId, userId);
    const isOrganizer = detail.organizerId === userId;
    return {
      id: detail.id,
      title: detail.title,
      location: detail.location,
      startsAt: detail.startsAt,
      status: detail.status,
      slots: detail.slots,
      sport: detail.sport,
      scoreA: detail.scoreA,
      scoreB: detail.scoreB,
      summary: detail.summary,
      isOrganizer,
      players: detail.participations.map((p) => ({
        name: p.userName,
        status: p.status,
        ...(isOrganizer && detail.totalPriceCents > 0
          ? { paid: p.paid }
          : {}),
      })),
      teams: detail.teams.map((t) => ({
        name: t.name,
        players: t.players.map((p) => p.name),
      })),
    };
  }

  private async getMyStats(
    userId: string,
    args: z.infer<typeof getMyStatsArgsSchema>,
    now: Date,
  ) {
    const since = periodStart(args.period, now);
    const manager = this.dataSource.manager;

    const partsQb = manager
      .createQueryBuilder(Participation, 'p')
      .innerJoinAndSelect('p.game', 'g')
      .where('p.userId = :userId', { userId })
      .andWhere('p.status = :status', { status: 'confirmed' })
      .andWhere('g.startsAt <= :now', { now });
    if (since) partsQb.andWhere('g.startsAt >= :since', { since });
    const parts = await partsQb.getMany();

    const gameIds = parts.map((p) => p.gameId);
    const assignments =
      gameIds.length === 0
        ? []
        : await manager.find(TeamAssignment, {
            where: { userId, gameId: In(gameIds) },
          });
    const teamByGame = new Map(
      assignments.map((a) => [a.gameId, a.team as 'A' | 'B']),
    );

    let wins = 0;
    let draws = 0;
    let losses = 0;
    let teamGoals = 0;
    let hasTeamGoals = false;

    for (const p of parts) {
      const g = p.game;
      const team = teamByGame.get(g.id) ?? null;
      const label = formatPlayerGameResult(g.scoreA, g.scoreB, team);
      if (!label || g.scoreA == null || g.scoreB == null) continue;
      if (team === 'A' || team === 'B') {
        hasTeamGoals = true;
        teamGoals += team === 'A' ? g.scoreA : g.scoreB;
      }
      if (label.startsWith('V ')) wins += 1;
      else if (label.startsWith('E ')) draws += 1;
      else if (label.startsWith('D ')) losses += 1;
    }

    const [profile, showUpRate] = await Promise.all([
      this.profiles.getById(userId, now),
      this.attendance.showUpRate(userId, now),
    ]);

    return {
      period: args.period,
      gamesPlayed: parts.length,
      gamesOrganized: profile.stats.gamesOrganized,
      wins,
      draws,
      losses,
      /** Golos da equipa do jogador quando a equipa é conhecida. */
      teamGoals: hasTeamGoals ? teamGoals : null,
      showUpRate: Math.round(showUpRate * 100) / 100,
      averageRating: profile.stats.averageRating,
    };
  }

  private async listMyGames(
    userId: string,
    args: z.infer<typeof listMyGamesArgsSchema>,
    now: Date,
  ) {
    const all = await this.games.listMine(userId);
    const filtered =
      args.filter === 'upcoming'
        ? all.filter(
            (g) =>
              new Date(g.startsAt) >= now &&
              g.status !== 'cancelled',
          )
        : all.filter((g) => new Date(g.startsAt) < now);
    return filtered.slice(0, args.limit).map((g) => ({
      id: g.id,
      title: g.title,
      location: g.location,
      startsAt: g.startsAt,
      status: g.status,
      sport: g.sport,
      scoreA: g.scoreA,
      scoreB: g.scoreB,
    }));
  }

  private async findVenues(args: z.infer<typeof findVenuesArgsSchema>) {
    const q = [args.query, args.city].filter(Boolean).join(' ').trim();
    const input: VenueSearchQuery = { q, limit: 8, radiusKm: 15 };
    const venues = await this.venues.search(input);
    return venues.map((v) => ({
      id: v.id,
      name: v.name,
      city: v.city,
      address: v.address,
      sports: v.sports,
    }));
  }

  private async draftGame(
    args: z.infer<typeof draftGameArgsSchema>,
    userId: string,
    now: Date,
  ): Promise<ToolRunResult> {
    if (args.text && !this.ai.hasApiKey) {
      return {
        content: {
          error: 'A IA não está ligada neste servidor.',
          draft: args.fields ?? {},
        },
      };
    }

    const action = await this.draftFromText(
      userId,
      { text: args.text, fields: args.fields },
      now,
    );

    return {
      content: {
        ok: action.missingFields.length === 0,
        draft: action.payload,
        missingFields: action.missingFields,
        needsVenue: action.needsVenue ?? false,
        note:
          action.missingFields.length === 0
            ? 'Rascunho completo. O utilizador confirma no cartão abaixo.'
            : `Faltam: ${action.missingFields.join(', ')}. Pergunta só esses campos.`,
      },
      actions: [action],
    };
  }

  /** Grupo pedido explicitamente, se sou membro (404 / 403 caso contrário). */
  async memberGroup(
    userId: string,
    groupId: string,
  ): Promise<{ id: string; name: string }> {
    const group = await this.groups.requireMine(groupId, userId);
    return { id: group.id, name: group.name };
  }

  /**
   * Mesma lógica do tool draft_game: extrai campos, resolve dia/hora, grupos e
   * campos. Usado pelo assistente e por POST /ai/parse-game (voz / texto).
   */
  async draftFromText(
    userId: string,
    opts: {
      text?: string;
      fields?: z.infer<typeof draftGameFieldsSchema>;
      /** Grupo já verificado com memberGroup (ecrã do grupo). */
      group?: { id: string; name: string };
      /**
       * true (parse-game): se a IA falhar, 502 em vez de um rascunho vazio.
       * false (tool do assistente): segue com o que houver.
       */
      strict?: boolean;
    },
    now = new Date(),
  ): Promise<CreateGameDraftAction> {
    let raw: unknown = {};
    if (opts.text) {
      try {
        const content = await this.ai.chat({
          system: buildDraftExtractPrompt(now),
          user: opts.text,
          json: true,
        });
        raw = JSON.parse(content) as unknown;
      } catch (err) {
        if (opts.strict) {
          // Só a mensagem do erro: nunca o texto do utilizador.
          this.logger.warn(`draft falhou: ${(err as Error).message}`);
          throw new HttpException(
            'A IA falhou a ler o texto. Tenta outra vez ou preenche à mão.',
            HttpStatus.BAD_GATEWAY,
          );
        }
        raw = {};
      }
    }

    const forcedGroup = opts.group ?? null;

    const sportHint =
      opts.fields?.sport ??
      (typeof (raw as { sport?: unknown }).sport === 'string'
        ? (raw as { sport: string }).sport
        : undefined);
    const defaults = await this.draftDefaults(userId, now, sportHint);
    const locationHint =
      opts.fields?.location ??
      (typeof (raw as { location?: unknown }).location === 'string'
        ? (raw as { location: string }).location
        : undefined);
    const venues = locationHint
      ? (
          await this.venues.search({
            q: locationHint,
            limit: 5,
            radiusKm: 15,
          })
        ).map((v) => ({ id: v.id, name: v.name, city: v.city }))
      : [];

    const groupName =
      opts.fields?.groupName ??
      (typeof (raw as { groupName?: unknown }).groupName === 'string'
        ? (raw as { groupName: string }).groupName
        : undefined);
    const matched = forcedGroup
      ? forcedGroup
      : groupName
        ? await this.matchGroup(userId, groupName)
        : null;

    const built = buildAssistantDraft({
      raw,
      now,
      defaults,
      venues,
      groupId: matched?.id ?? null,
      groupName: matched?.name ?? null,
      fields: opts.fields,
    });

    return {
      type: 'create_game_draft',
      payload: built.payload,
      missingFields: built.missingFields,
      needsVenue: built.needsVenue || undefined,
      venueOptions:
        built.venueOptions.length > 0 ? built.venueOptions : undefined,
    };
  }

  private async draftDefaults(
    userId: string,
    now: Date,
    sportHint?: string,
  ): Promise<{ subs: number; totalPriceCents: number; sport: Sport }> {
    const mine = await this.games.listMine(userId);
    const past = mine
      .filter((g) => new Date(g.startsAt) < now && g.status !== 'cancelled')
      .sort(
        (a, b) =>
          new Date(b.startsAt).getTime() - new Date(a.startsAt).getTime(),
      );
    const wantSport =
      sportHint && sportHint in SPORTS ? (sportHint as Sport) : undefined;
    const similar = wantSport
      ? past.find((g) => g.sport === wantSport)
      : undefined;
    const last = similar ?? past[0];
    if (!last) {
      return {
        sport: wantSport ?? 'football',
        subs: 2,
        totalPriceCents: 0,
      };
    }
    return {
      sport: last.sport,
      subs: last.subs ?? 2,
      totalPriceCents: last.totalPriceCents,
    };
  }

  /**
   * Melhor horário de um grupo pelo nome (o modelo não conhece ids) ou pelo id.
   * O nome só é procurado nos grupos do utilizador; a pertença é sempre
   * verificada por BestSlotService.forGroup (403 / 404).
   */
  async groupBestSlot(
    args: z.infer<typeof getGroupBestSlotArgsSchema>,
    userId: string,
    now: Date,
  ): Promise<ToolRunResult> {
    let groupId = args.groupId;
    if (!groupId && args.groupName) {
      const match = await this.matchGroup(userId, args.groupName);
      if (!match) {
        return {
          content: {
            notFound: true,
            error: 'Não encontrei esse grupo entre os teus.',
          },
        };
      }
      groupId = match.id;
    }
    return {
      content: await this.bestSlot.forGroup(groupId!, userId, now),
    };
  }

  private async matchGroup(
    userId: string,
    name: string,
  ): Promise<{ id: string; name: string } | null> {
    const groups = await this.groups.listMine(userId);
    const want = foldPt(name);
    const hit = groups.find((g) => foldPt(g.name) === want);
    return hit ? { id: hit.id, name: hit.name } : null;
  }
}

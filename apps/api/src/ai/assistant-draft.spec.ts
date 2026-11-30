import { buildAssistantDraft } from './assistant-draft.js';

const MON = new Date('2026-11-30T10:00:00.000Z');
const GROUP = '11111111-1111-4111-8111-111111111111';

describe('buildAssistantDraft', () => {
  const defaults = { subs: 2, totalPriceCents: 0, sport: 'football' as const };

  it('resolve sexta+21h e preenche título, sport e defeitos', () => {
    const built = buildAssistantDraft({
      raw: {
        location: 'Romariz',
        day: 'sexta',
        time: '21h',
        slots: 10,
      },
      now: MON,
      defaults,
      venues: [],
    });
    expect(built.missingFields).toEqual([]);
    expect(built.createInput).toMatchObject({
      title: 'Futebol sexta 21h',
      location: 'Romariz',
      startsAt: '2026-12-04T21:00:00.000Z',
      slots: 10,
      subs: 2,
      totalPriceCents: 0,
      sport: 'football',
    });
    expect(built.payload.startsAt).toBe('2026-12-04T21:00:00.000Z');
  });

  it('fields.day/time têm prioridade sobre o raw do modelo', () => {
    const built = buildAssistantDraft({
      raw: {
        location: 'Romariz',
        day: 'segunda',
        time: '10h',
        slots: 10,
      },
      now: MON,
      defaults,
      venues: [],
      fields: { day: 'sexta', time: '21h', location: 'Romariz', slots: 10 },
    });
    expect(built.payload.startsAt).toBe('2026-12-04T21:00:00.000Z');
    expect(built.missingFields).toEqual([]);
  });

  it('lista missingFields quando falta local ou hora', () => {
    const built = buildAssistantDraft({
      raw: { day: 'sexta', slots: 10 },
      now: MON,
      defaults,
      venues: [],
    });
    expect(built.missingFields).toEqual(
      expect.arrayContaining(['location', 'startsAt']),
    );
    expect(built.createInput).toBeNull();
  });

  it('liga venueId se só há um resultado; needsVenue se há vários', () => {
    const one = buildAssistantDraft({
      raw: {
        location: 'Romariz',
        day: 'sexta',
        time: '21h',
        slots: 10,
      },
      now: MON,
      defaults,
      venues: [{ id: GROUP, name: 'Romariz', city: null }],
    });
    expect(one.payload.venueId).toBe(GROUP);
    expect(one.payload.venueName).toBe('Romariz');
    expect(one.needsVenue).toBe(false);

    const many = buildAssistantDraft({
      raw: {
        location: 'Romariz',
        day: 'sexta',
        time: '21h',
        slots: 10,
      },
      now: MON,
      defaults,
      venues: [
        { id: GROUP, name: 'A', city: null },
        { id: '22222222-2222-4222-8222-222222222222', name: 'B', city: null },
      ],
    });
    expect(many.needsVenue).toBe(true);
    expect(many.payload.venueId).toBeNull();
    expect(many.venueOptions).toHaveLength(2);
  });

  it('rejeita dia passado e marca startsAt em falta', () => {
    const built = buildAssistantDraft({
      raw: { location: 'X', day: 'hoje', time: '09:00', slots: 10 },
      now: MON,
      defaults,
      venues: [],
    });
    expect(built.missingFields).toContain('startsAt');
    expect(built.payload.notes).toMatch(/passou/i);
  });

  it('hora de verão: sábado 18h em junho → 17:00Z', () => {
    // Segunda 15 Jun 2026 10:00 UTC (= Lisboa WEST).
    const juneMon = new Date('2026-06-15T10:00:00.000Z');
    const built = buildAssistantDraft({
      raw: {
        location: 'Porto',
        day: 'sábado',
        time: '18h',
        slots: 10,
      },
      now: juneMon,
      defaults,
      venues: [],
    });
    expect(built.payload.startsAt).toBe('2026-06-20T17:00:00.000Z');
  });

  it('passa groupId e groupName', () => {
    const built = buildAssistantDraft({
      raw: {
        location: 'Romariz',
        day: 'sexta',
        time: '21h',
        slots: 10,
      },
      now: MON,
      defaults,
      venues: [],
      groupId: GROUP,
      groupName: 'Amigos',
    });
    expect(built.payload.groupId).toBe(GROUP);
    expect(built.payload.groupName).toBe('Amigos');
    expect(built.createInput?.groupId).toBe(GROUP);
  });

  it('groupName sem match → sem groupName no payload e nota a pedir o grupo', () => {
    const built = buildAssistantDraft({
      raw: {
        location: 'Romariz',
        day: 'sexta',
        time: '21h',
        slots: 10,
      },
      now: MON,
      defaults,
      venues: [],
      groupId: null,
      groupName: 'Inexistente',
    });
    expect(built.payload.groupId).toBeNull();
    expect(built.payload.groupName).toBeUndefined();
    expect(built.payload.notes).toMatch(/Não encontrei o grupo Inexistente/);
  });
});

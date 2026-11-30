import { buildAssistantDraft } from './assistant-draft.js';

const MON = new Date('2026-11-30T10:00:00.000Z');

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
      venues: [{ id: '11111111-1111-4111-8111-111111111111', name: 'Romariz', city: null }],
    });
    expect(one.payload.venueId).toBe('11111111-1111-4111-8111-111111111111');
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
        { id: '11111111-1111-4111-8111-111111111111', name: 'A', city: null },
        { id: '22222222-2222-4222-8222-222222222222', name: 'B', city: null },
      ],
    });
    expect(many.needsVenue).toBe(true);
    expect(many.payload.venueId).toBeNull();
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
});

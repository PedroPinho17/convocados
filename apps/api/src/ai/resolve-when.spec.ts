import { lisbonClock } from '@convocados/shared';
import { parseTimePt, resolveRelativeWhen } from './resolve-when.js';

/** Segunda-feira, 30 de novembro de 2026, 10:00 em Portugal (inverno = UTC). */
const MON = new Date('2026-11-30T10:00:00.000Z');

describe('parseTimePt', () => {
  it('aceita 21h, 21:00, 9 da noite, 9h da noite, meio-dia e meia-noite', () => {
    expect(parseTimePt('21h')).toBe('21:00');
    expect(parseTimePt('21:00')).toBe('21:00');
    expect(parseTimePt('9 da noite')).toBe('21:00');
    expect(parseTimePt('9h da noite')).toBe('21:00');
    expect(parseTimePt('9h30')).toBe('09:30');
    expect(parseTimePt('meio-dia')).toBe('12:00');
    expect(parseTimePt('meia-noite')).toBe('00:00');
  });
});

describe('resolveRelativeWhen', () => {
  it('Mon 30 Nov 2026 + sexta às 21h → Fri 4 Dec 2026 21:00 Europe/Lisbon', () => {
    const r = resolveRelativeWhen({ day: 'sexta', time: '21h' }, MON);
    expect(r).toEqual({
      ok: true,
      startsAt: '2026-12-04T21:00:00.000Z',
      date: '2026-12-04',
      time: '21:00',
      weekdayName: 'sexta',
    });
    expect(lisbonClock(new Date((r as { startsAt: string }).startsAt)).weekday).toBe(
      5,
    );
  });

  it('aceita sexta-feira', () => {
    const r = resolveRelativeWhen({ day: 'sexta-feira', time: '21h' }, MON);
    expect(r).toMatchObject({ ok: true, date: '2026-12-04' });
  });

  it('próxima quinta a partir de segunda → 3 Dez', () => {
    const r = resolveRelativeWhen({ day: 'próxima quinta', time: '20h' }, MON);
    expect(r).toMatchObject({
      ok: true,
      date: '2026-12-03',
      weekdayName: 'quinta',
      startsAt: '2026-12-03T20:00:00.000Z',
    });
  });

  it('dia desconhecido → erro', () => {
    const r = resolveRelativeWhen({ day: 'foiadia', time: '21h' }, MON);
    expect(r).toEqual({ ok: false, error: 'Não percebi o dia.' });
  });

  it('meio-dia', () => {
    const r = resolveRelativeWhen({ day: 'amanhã', time: 'meio-dia' }, MON);
    expect(r).toMatchObject({
      ok: true,
      date: '2026-12-01',
      time: '12:00',
      startsAt: '2026-12-01T12:00:00.000Z',
    });
  });

  it('hora de verão (WEST): sábado 18h em junho → 17:00Z', () => {
    const juneMon = new Date('2026-06-15T10:00:00.000Z');
    const r = resolveRelativeWhen({ day: 'sábado', time: '18h' }, juneMon);
    expect(r).toMatchObject({
      ok: true,
      date: '2026-06-20',
      startsAt: '2026-06-20T17:00:00.000Z',
    });
  });

  it('se hoje é sexta e a hora ainda não passou, usa hoje', () => {
    // Sexta 4 Dez 2026, 18:00 UTC (= Lisboa no inverno).
    const fri = new Date('2026-12-04T18:00:00.000Z');
    const r = resolveRelativeWhen({ day: 'sexta', time: '21h' }, fri);
    expect(r).toMatchObject({
      ok: true,
      date: '2026-12-04',
      startsAt: '2026-12-04T21:00:00.000Z',
    });
  });

  it('se hoje é sexta e a hora já passou, usa a sexta seguinte', () => {
    const friNight = new Date('2026-12-04T22:00:00.000Z');
    const r = resolveRelativeWhen({ day: 'sexta', time: '21h' }, friNight);
    expect(r).toMatchObject({
      ok: true,
      date: '2026-12-11',
      startsAt: '2026-12-11T21:00:00.000Z',
    });
  });

  it('amanhã a partir de segunda → terça', () => {
    const r = resolveRelativeWhen({ day: 'amanhã', time: '21:00' }, MON);
    expect(r).toMatchObject({
      ok: true,
      date: '2026-12-01',
      weekdayName: 'terça',
      startsAt: '2026-12-01T21:00:00.000Z',
    });
  });

  it('hoje com hora futura', () => {
    const r = resolveRelativeWhen({ day: 'hoje', time: '21h' }, MON);
    expect(r).toMatchObject({
      ok: true,
      date: '2026-11-30',
      startsAt: '2026-11-30T21:00:00.000Z',
    });
  });

  it('hoje com hora já passada é rejeitado', () => {
    const r = resolveRelativeWhen({ day: 'hoje', time: '09:00' }, MON);
    expect(r).toEqual({ ok: false, error: 'A data já passou.' });
  });

  it('sábado que vem a partir de segunda → 5 Dez', () => {
    const r = resolveRelativeWhen(
      { day: 'sábado que vem', time: '18h' },
      MON,
    );
    expect(r).toMatchObject({
      ok: true,
      date: '2026-12-05',
      weekdayName: 'sábado',
      startsAt: '2026-12-05T18:00:00.000Z',
    });
  });
});

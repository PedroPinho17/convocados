import { lisbonToUtcIso } from './ai-draft.js';

describe('lisbonToUtcIso', () => {
  it('no inverno, Portugal está em UTC', () => {
    expect(lisbonToUtcIso('2026-11-27', '21:00')).toBe(
      '2026-11-27T21:00:00.000Z',
    );
  });

  it('no verão, Portugal está em UTC+1', () => {
    expect(lisbonToUtcIso('2027-07-10', '21:00')).toBe(
      '2027-07-10T20:00:00.000Z',
    );
  });

  it('nos dias de mudança de hora', () => {
    // 28 mar 2027: às 01:00 UTC passa para UTC+1. 21:00 já é hora de verão.
    expect(lisbonToUtcIso('2027-03-28', '21:00')).toBe(
      '2027-03-28T20:00:00.000Z',
    );
    // 31 out 2027: volta a UTC.
    expect(lisbonToUtcIso('2027-10-31', '21:00')).toBe(
      '2027-10-31T21:00:00.000Z',
    );
  });

  it('recusa datas e horas que não existem', () => {
    expect(lisbonToUtcIso('2027-02-31', '21:00')).toBeNull();
    expect(lisbonToUtcIso('2027-11-27', '25:00')).toBeNull();
    expect(lisbonToUtcIso('27/11/2027', '21:00')).toBeNull();
    expect(lisbonToUtcIso('2027-11-27', '21h')).toBeNull();
    // Às 01:00 de 28 mar 2027 o relógio salta para as 02:00: 01:30 não existe.
    expect(lisbonToUtcIso('2027-03-28', '01:30')).toBeNull();
  });
});

import { describe, expect, it } from 'vitest';
import {
  combineTeamSkill,
  eloDelta,
  eloKFactor,
  eloToSkill,
  expectedScore,
  goalDiffMultiplier,
} from '../index';

describe('Elo', () => {
  it('expectedScore: iguais → 0.5; favorito > 0.5', () => {
    expect(expectedScore(1000, 1000)).toBeCloseTo(0.5, 5);
    expect(expectedScore(1200, 1000)).toBeGreaterThan(0.5);
    expect(expectedScore(1000, 1200)).toBeLessThan(0.5);
  });

  it('K: 32 abaixo de 10 jogos, 20 a partir de 10', () => {
    expect(eloKFactor(0)).toBe(32);
    expect(eloKFactor(9)).toBe(32);
    expect(eloKFactor(10)).toBe(20);
    expect(eloKFactor(50)).toBe(20);
  });

  it('empate com ratings iguais → delta 0', () => {
    expect(
      eloDelta({ expected: 0.5, score: 0.5, gamesCounted: 0 }),
    ).toBe(0);
  });

  it('vitória do underdog dá delta positivo; derrota negativo', () => {
    const win = eloDelta({
      expected: expectedScore(1000, 1200),
      score: 1,
      gamesCounted: 0,
    });
    const loss = eloDelta({
      expected: expectedScore(1000, 1200),
      score: 0,
      gamesCounted: 0,
    });
    expect(win).toBeGreaterThan(0);
    expect(loss).toBeLessThan(0);
  });

  it('goalDiffMultiplier: empate 1, cap 1.5', () => {
    expect(goalDiffMultiplier(1, 1)).toBe(1);
    expect(goalDiffMultiplier(2, 1)).toBe(1);
    expect(goalDiffMultiplier(5, 1)).toBe(Math.min(1.5, 2));
    expect(goalDiffMultiplier(10, 0)).toBe(1.5);
  });

  it('combineTeamSkill: com ≥5 jogos usa só Elo; com 0 usa Bayesiana', () => {
    const eloOnly = combineTeamSkill(1400, 5, 3);
    expect(eloOnly).toBe(eloToSkill(1400));
    expect(combineTeamSkill(1400, 0, 3)).toBe(3);
  });
});

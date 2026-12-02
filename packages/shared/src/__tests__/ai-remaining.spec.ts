import { describe, expect, it } from 'vitest';
import { aiRemainingText } from '../index';

describe('aiRemainingText', () => {
  it('sem valor da API: não mostra nada', () => {
    expect(aiRemainingText(null)).toBeNull();
    expect(aiRemainingText(undefined)).toBeNull();
  });

  it('singular, plural e zero em português', () => {
    expect(aiRemainingText(0)).toBe('Já não tens pedidos de IA hoje.');
    expect(aiRemainingText(1)).toBe('Resta 1 pedido de IA hoje.');
    expect(aiRemainingText(7)).toBe('Restam 7 pedidos de IA hoje.');
  });
});

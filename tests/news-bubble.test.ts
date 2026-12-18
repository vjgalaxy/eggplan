import { describe, expect, it } from 'vitest';
import { config } from '../src/data/config.ts';
import { afterShown, ago, initialState, parseState, pickExample, waitMs, type BubbleExample } from '../src/components/news-bubble.ts';

const { maxPorSesion, primeraTrasSeg, siguienteTrasMin } = config.burbuja;
const example = (id: number, nombre: string): BubbleExample => ({ id, nick: `n${id}`, avatar: null, nombre, categoria: 'otros', tipo: 'bien', at: new Date(0).toISOString() });

describe('burbuja de novedades', () => {
  it('la primera aparece al azar dentro de la ventana configurada', () => {
    expect(waitMs(initialState(0, () => 0), 0)).toBe(primeraTrasSeg[0] * 1000);
    expect(waitMs(initialState(0, () => 1), 0)).toBe(primeraTrasSeg[1] * 1000);
  });

  it('se espacia entre apariciones y no pasa del máximo por sesión', () => {
    let state = initialState(0, () => 0);
    let now = state.nextAt;
    for (let i = 0; i < maxPorSesion; i += 1) {
      expect(waitMs(state, now)).toBe(0);
      state = afterShown(state, now, i, () => 0);
      if (i < maxPorSesion - 1) expect(waitMs(state, now)).toBe(siguienteTrasMin[0] * 60_000);
      now = state.nextAt;
    }
    expect(waitMs(state, now)).toBeNull();
    expect(state.seen).toEqual([...Array(maxPorSesion).keys()]);
  });

  it('un estado guardado ilegible empieza una sesión nueva', () => {
    expect(parseState('{roto', 0, () => 0)).toEqual(initialState(0, () => 0));
    expect(parseState(null, 0, () => 0).shown).toBe(0);
    expect(parseState(JSON.stringify({ shown: 1, nextAt: 5, seen: [3, 'x'] }), 0)).toEqual({ shown: 1, nextAt: 5, seen: [3] });
  });

  it('aparece nada más entrar', () => {
    expect(waitMs(initialState(0), 0)).toBeLessThanOrEqual(primeraTrasSeg[1] * 1000);
    expect(primeraTrasSeg[1]).toBeLessThanOrEqual(5);
  });

  it('elige un ejemplo que no haya enseñado; si ya los enseñó todos, repite; sin artículos no hay ejemplo', () => {
    const list = [example(1, 'Patata'), example(2, 'Leña'), example(3, 'Miel')];
    expect(pickExample(list, [1], () => 0)?.nombre).toBe('Leña');
    expect(pickExample(list, [1], () => 0.99)?.nombre).toBe('Miel');
    expect(pickExample(list, [1, 2, 3], () => 0)?.nombre).toBe('Patata');
    expect(pickExample([], [], () => 0)).toBeNull();
  });

  it('dice hace cuánto', () => {
    const now = Date.parse('2026-12-18T12:00:00Z');
    expect(ago('2026-12-18T11:59:30Z', now)).toBe('hace un momento');
    expect(ago('2026-12-18T11:15:00Z', now)).toBe('hace 45 min');
    expect(ago('2026-12-18T07:00:00Z', now)).toBe('hace 5 h');
    expect(ago('2026-12-17T11:00:00Z', now)).toBe('hace 1 día');
    // Lo antiguo no se fecha: se cuenta solo el producto.
    expect(ago('2026-09-01T12:00:00Z', now)).toBe('');
  });
});

/**
 * Cuándo aparece la burbuja de novedades y qué ejemplo cuenta. Lógica pura (sin navegador), para probarla.
 *
 * La «sesión» es la pestaña (sessionStorage): como cada sección es una página nueva, el estado se
 * guarda ahí y los temporizadores se reanudan al cambiar de página.
 *  - Aparece nada más entrar (a los `primeraTrasSeg` segundos, lo justo para que cargue la página).
 *  - Después, como mucho `maxPorSesion` veces, separadas al azar por `siguienteTrasMin`.
 *  - El ejemplo es al azar entre lo último que han subido las demás familias, sin repetir.
 */
import { config } from '../data/config.ts';

export interface BubbleState {
  shown: number;
  /** Marca de tiempo (ms) a partir de la que puede volver a aparecer. */
  nextAt: number;
  /** Artículos ya enseñados como ejemplo en esta sesión. */
  seen: number[];
}

/** Un artículo subido hace poco por otra familia. */
export interface BubbleExample {
  id: number;
  nick: string;
  avatar: string | null;
  nombre: string;
  categoria: string;
  tipo: 'bien' | 'servicio' | 'prestamo';
  at: string;
}

type Random = () => number;

const between = (range: readonly [number, number], rnd: Random) => range[0] + (range[1] - range[0]) * rnd();

export function initialState(now: number, rnd: Random = Math.random): BubbleState {
  return { shown: 0, nextAt: now + between(config.burbuja.primeraTrasSeg, rnd) * 1000, seen: [] };
}

/** Lee el estado guardado; si falta o está roto, empieza una sesión nueva. */
export function parseState(raw: string | null, now: number, rnd: Random = Math.random): BubbleState {
  try {
    const value = JSON.parse(raw ?? '') as Partial<BubbleState>;
    if (typeof value.shown === 'number' && typeof value.nextAt === 'number' && Array.isArray(value.seen)) {
      return { shown: value.shown, nextAt: value.nextAt, seen: value.seen.filter((n): n is number => typeof n === 'number') };
    }
  } catch {
    // Estado ilegible: se empieza de cero.
  }
  return initialState(now, rnd);
}

/** Milisegundos que faltan para poder enseñarla, o null si ya no toca en esta sesión. */
export function waitMs(state: BubbleState, now: number): number | null {
  if (state.shown >= config.burbuja.maxPorSesion) return null;
  return Math.max(0, state.nextAt - now);
}

export function afterShown(state: BubbleState, now: number, exampleId: number | null, rnd: Random = Math.random): BubbleState {
  return {
    shown: state.shown + 1,
    nextAt: now + between(config.burbuja.siguienteTrasMin, rnd) * 60_000,
    seen: exampleId === null ? state.seen : [...state.seen, exampleId],
  };
}

/** Un ejemplo al azar que no se haya enseñado (si ya se enseñaron todos, vale cualquiera); null si no hay ninguno. */
export function pickExample(examples: readonly BubbleExample[], seen: readonly number[], rnd: Random = Math.random): BubbleExample | null {
  const fresh = examples.filter((e) => !seen.includes(e.id));
  const pool = fresh.length > 0 ? fresh : examples;
  return pool[Math.floor(rnd() * pool.length)] ?? null;
}

/**
 * «hace un momento», «hace 5 min», «hace 3 h», «hace 2 días»; cadena vacía si es más antiguo que
 * `burbuja.recienteDias` (decir «hace 90 días» quitaría las ganas en vez de darlas).
 */
export function ago(iso: string, now: number): string {
  const min = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60_000));
  if (min < 2) return 'hace un momento';
  if (min < 60) return `hace ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `hace ${h} h`;
  const d = Math.floor(h / 24);
  if (d > config.burbuja.recienteDias) return '';
  return d === 1 ? 'hace 1 día' : `hace ${d} días`;
}

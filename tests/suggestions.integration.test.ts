import { beforeEach, describe, expect, it } from 'vitest';
import type { Db } from '../src/lib/db/index.ts';
import { makeTestDb } from './helpers/test-db.ts';
import { config } from '../src/data/config.ts';
import { createSuggestion, listSuggestions, setSuggestionRead } from '../src/lib/suggestions.ts';

let db: Db;
let ana: number;
let beto: number;

async function user(seat: number, nick: string): Promise<number> {
  const { rows } = await db.query<{ id: number }>(`INSERT INTO users (seat, nick, role, status) VALUES ($1, $2, 'member', 'activo') RETURNING id`, [seat, nick]);
  return rows[0]?.id as number;
}

beforeEach(async () => {
  db = await makeTestDb();
  ana = await user(1, 'Peliqueiro');
  beto = await user(2, 'Cigarrón');
});

describe('buzón de sugerencias', () => {
  it('guarda el texto tal cual y lo lista con el nick, lo más reciente primero', async () => {
    expect(await createSuggestion(db, ana, '  Más fotos <b>por favor</b>  ')).toEqual({ ok: true });
    await createSuggestion(db, beto, 'Un calendario de mercados');
    const list = await listSuggestions(db);
    expect(list.map((s) => [s.nick, s.cuerpo, s.read])).toEqual([
      ['Cigarrón', 'Un calendario de mercados', false],
      ['Peliqueiro', 'Más fotos <b>por favor</b>', false],
    ]);
  });

  it('valida vacío y longitud', async () => {
    expect(await createSuggestion(db, ana, '   ')).toEqual({ ok: false, code: 'empty' });
    expect(await createSuggestion(db, ana, 'x'.repeat(config.sugerencias.maxCaracteres + 1))).toEqual({ ok: false, code: 'too_long' });
    expect(await createSuggestion(db, ana, 'ñ'.repeat(config.sugerencias.maxCaracteres))).toEqual({ ok: true });
  });

  it('limita los envíos diarios por persona y frena a las plazas bloqueadas', async () => {
    for (let i = 0; i < config.sugerencias.maxPorDia; i += 1) await createSuggestion(db, ana, `idea ${i}`);
    expect(await createSuggestion(db, ana, 'una más')).toEqual({ ok: false, code: 'too_many' });
    expect(await createSuggestion(db, beto, 'yo sí puedo')).toEqual({ ok: true });
    await db.query(`UPDATE users SET status = 'bloqueado' WHERE id = $1`, [beto]);
    expect(await createSuggestion(db, beto, 'ya no')).toEqual({ ok: false, code: 'blocked' });
  });

  it('se puede marcar como leída y sin leer', async () => {
    await createSuggestion(db, ana, 'hola');
    const id = (await listSuggestions(db))[0]?.id as number;
    expect(await setSuggestionRead(db, id, true)).toBe(true);
    expect((await listSuggestions(db))[0]?.read).toBe(true);
    expect(await setSuggestionRead(db, id, false)).toBe(true);
    expect((await listSuggestions(db))[0]?.read).toBe(false);
    expect(await setSuggestionRead(db, 9999, true)).toBe(false);
  });
});

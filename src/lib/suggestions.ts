/**
 * Buzón de sugerencias. Las familias escriben; solo la administración las lee (con el nick de
 * quien escribe). Límite diario por persona, comprobado con la fila de la persona bloqueada.
 * Los textos se guardan tal cual y la interfaz los muestra siempre como texto (nunca como HTML).
 */
import type { Db, Queryable } from './db/index.ts';
import { config } from '../data/config.ts';

export interface SuggestionView {
  id: number;
  nick: string;
  avatar: string | null;
  cuerpo: string;
  createdAt: string;
  read: boolean;
}

export type SuggestionError = 'empty' | 'too_long' | 'too_many' | 'blocked';

export async function createSuggestion(db: Db, userId: number, text: string): Promise<{ ok: true } | { ok: false; code: SuggestionError }> {
  const cuerpo = text.replace(/\r\n?/g, '\n').trim();
  if (cuerpo.length === 0) return { ok: false, code: 'empty' };
  if ([...cuerpo].length > config.sugerencias.maxCaracteres) return { ok: false, code: 'too_long' };

  return db.tx(async (q) => {
    const { rows: me } = await q.query<{ status: string }>('SELECT status FROM users WHERE id = $1 FOR UPDATE', [userId]);
    if (!me[0] || me[0].status === 'bloqueado') return { ok: false, code: 'blocked' } as const;
    const { rows: recent } = await q.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM suggestions WHERE user_id = $1 AND created_at > now() - interval '1 day'`,
      [userId],
    );
    if ((recent[0]?.n ?? 0) >= config.sugerencias.maxPorDia) return { ok: false, code: 'too_many' } as const;
    await q.query('INSERT INTO suggestions (user_id, cuerpo) VALUES ($1, $2)', [userId, cuerpo]);
    return { ok: true } as const;
  });
}

/** Todas las sugerencias para la administración, las más recientes primero. */
export async function listSuggestions(db: Queryable): Promise<SuggestionView[]> {
  const { rows } = await db.query<{ id: number; nick: string; avatar: string | null; cuerpo: string; created_at: Date; read_at: Date | null }>(
    `SELECT s.id, u.nick, u.avatar, s.cuerpo, s.created_at, s.read_at
       FROM suggestions s JOIN users u ON u.id = s.user_id
      ORDER BY s.created_at DESC, s.id DESC LIMIT 500`,
  );
  return rows.map((r) => ({
    id: r.id,
    nick: r.nick,
    avatar: r.avatar,
    cuerpo: r.cuerpo,
    createdAt: new Date(r.created_at).toISOString(),
    read: r.read_at !== null,
  }));
}

/** Marca una sugerencia como leída o sin leer. false si no existe. */
export async function setSuggestionRead(db: Queryable, id: number, read: boolean): Promise<boolean> {
  const { rows } = await db.query(
    `UPDATE suggestions SET read_at = CASE WHEN $2::boolean THEN coalesce(read_at, now()) END WHERE id = $1 RETURNING id`,
    [id, read],
  );
  return rows.length > 0;
}

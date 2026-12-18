/**
 * Avisos automáticos en la Plaza: cuando una familia añade un artículo a su stock o publica en
 * «Se busca». Son mensajes de la propia familia (`kind = 'aviso'`), así que ella o la
 * administración pueden borrarlos. No cuentan para el límite de mensajes.
 *
 * Para que apuntar muchas cosas seguidas no llene la Plaza, se amplía el último aviso si es de la
 * misma familia y del mismo tipo, es reciente y nadie ha escrito después.
 *
 * Nunca hacen fallar la acción principal: el artículo ya está guardado, así que un error solo se anota.
 */
import type { Db, Queryable } from '../db/index.ts';
import { config } from '../../data/config.ts';
import { t } from '../../i18n/es.ts';
import { logServerError } from '../log.ts';

export type NoticeKind = 'stock' | 'busca';

/** Letras que pueden ocupar los nombres; el resto se resume en «y N más» (el mensaje admite 500). */
const NAMES_MAX = 400;

function noticeText(tipo: NoticeKind, nombres: readonly string[]): string {
  const shown: string[] = [];
  for (const nombre of nombres) {
    if (shown.length > 0 && [...shown, nombre].join(', ').length > NAMES_MAX) break;
    shown.push(nombre);
  }
  const rest = nombres.length - shown.length;
  const list = rest > 0 ? `${shown.join(', ')} ${t.plaza.avisos.yMas(rest)}` : shown.join(', ');
  return t.plaza.avisos[tipo](list);
}

interface LastMessage {
  id: number;
  user_id: number;
  aviso_tipo: NoticeKind | null;
  aviso_nombres: string[] | null;
  reciente: boolean;
}

async function publish(q: Queryable, userId: number, tipo: NoticeKind, nombre: string): Promise<void> {
  // La fila de la persona hace de cerrojo: dos altas a la vez no crean dos avisos.
  await q.query('SELECT 1 FROM users WHERE id = $1 FOR UPDATE', [userId]);
  const { rows } = await q.query<LastMessage>(
    `SELECT id, user_id, aviso_tipo, aviso_nombres,
            (deleted_at IS NULL AND COALESCE(edited_at, created_at) > now() - ($1::int * interval '1 minute')) AS reciente
       FROM chat_messages ORDER BY id DESC LIMIT 1`,
    [config.chat.agruparAvisosMin],
  );
  const last = rows[0];

  if (last && last.reciente && last.user_id === userId && last.aviso_tipo === tipo) {
    const nombres = last.aviso_nombres ?? [];
    if (nombres.includes(nombre)) return;
    const next = [...nombres, nombre];
    await q.query('UPDATE chat_messages SET cuerpo = $2, aviso_nombres = $3::text[], edited_at = now() WHERE id = $1', [
      last.id,
      noticeText(tipo, next),
      next,
    ]);
    return;
  }

  await q.query(
    `INSERT INTO chat_messages (user_id, kind, cuerpo, aviso_tipo, aviso_nombres) VALUES ($1, 'aviso', $2, $3, $4::text[])`,
    [userId, noticeText(tipo, [nombre]), tipo, [nombre]],
  );
}

async function announce(db: Db, userId: number, tipo: NoticeKind, nameQuery: string, id: number): Promise<void> {
  try {
    await db.tx(async (q) => {
      const { rows } = await q.query<{ nombre: string }>(nameQuery, [id, userId]);
      if (rows[0]) await publish(q, userId, tipo, rows[0].nombre);
    });
  } catch (error) {
    logServerError('aviso en la Plaza', error);
  }
}

/** Avisa de un artículo recién añadido al stock. */
export const announceStockItem = (db: Db, userId: number, stockId: number): Promise<void> =>
  announce(
    db,
    userId,
    'stock',
    `SELECT COALESCE(c.nombre, s.custom_name) AS nombre
       FROM stock_items s LEFT JOIN catalog_items c ON c.id = s.catalog_item_id
      WHERE s.id = $1 AND s.user_id = $2`,
    stockId,
  );

/** Avisa de una búsqueda recién publicada. */
export const announceWant = (db: Db, userId: number, wantId: number): Promise<void> =>
  announce(
    db,
    userId,
    'busca',
    `SELECT COALESCE(c.nombre, w.texto_libre) AS nombre
       FROM wants w LEFT JOIN catalog_items c ON c.id = w.catalog_item_id
      WHERE w.id = $1 AND w.user_id = $2`,
    wantId,
  );

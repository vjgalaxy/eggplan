/**
 * Ajustes de la comunidad que la administración cambia desde el panel (tabla `app_settings`).
 * Si falta una fila, rige el valor por defecto de aquí.
 */
import type { Db, Queryable } from './db/index.ts';
import { audit } from './auth/admin.ts';

export interface AppSettings {
  /** Burbuja de novedades en el área de las familias. */
  burbujaNovedades: boolean;
}

const DEFAULTS: AppSettings = { burbujaNovedades: true };

export async function getSettings(db: Queryable): Promise<AppSettings> {
  const { rows } = await db.query<{ clave: string; valor: unknown }>('SELECT clave, valor FROM app_settings');
  const burbuja = rows.find((r) => r.clave === 'burbuja_novedades')?.valor;
  return { burbujaNovedades: typeof burbuja === 'boolean' ? burbuja : DEFAULTS.burbujaNovedades };
}

export async function setBubbleEnabled(db: Db, adminId: number, enabled: boolean): Promise<void> {
  await db.tx(async (q) => {
    await q.query(
      `INSERT INTO app_settings (clave, valor, updated_at, updated_by) VALUES ('burbuja_novedades', $1::jsonb, now(), $2)
       ON CONFLICT (clave) DO UPDATE SET valor = EXCLUDED.valor, updated_at = now(), updated_by = EXCLUDED.updated_by`,
      [JSON.stringify(enabled), adminId],
    );
    await audit(q, adminId, enabled ? 'burbuja_activada' : 'burbuja_desactivada', null);
  });
}

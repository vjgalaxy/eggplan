import type { APIRoute } from 'astro';
import { config } from '../../data/config.ts';
import { db } from '../../lib/server.ts';
import { json, jsonError } from '../../lib/http.ts';
import { getSettings } from '../../lib/settings.ts';
import { listRecentExamples } from '../../lib/stock/stock.ts';

/** Para la burbuja de novedades: lo último que han subido las demás familias. */
export const GET: APIRoute = async ({ locals }) => {
  const user = locals.user;
  if (user?.role !== 'member') return jsonError(403, 'forbidden', 'No tienes permiso para esto.');
  const database = await db();
  if (!(await getSettings(database)).burbujaNovedades) return json({ ok: true, enabled: false, examples: [] });
  return json({ ok: true, enabled: true, examples: await listRecentExamples(database, user.id, config.burbuja.ejemplos) });
};

import type { APIRoute } from 'astro';
import { z } from 'zod';
import { db } from '../../../lib/server.ts';
import { json, jsonError, parseBody } from '../../../lib/http.ts';
import { getSettings, setBubbleEnabled } from '../../../lib/settings.ts';

/** Ajustes de la comunidad (por ahora, la burbuja de novedades). */
export const GET: APIRoute = async ({ locals }) => {
  if (locals.user?.role !== 'admin') return jsonError(403, 'forbidden', 'No tienes permiso para esto.');
  return json({ ok: true, settings: await getSettings(await db()) });
};

const schema = z.object({ burbujaNovedades: z.boolean() });

export const POST: APIRoute = async ({ request, locals }) => {
  const user = locals.user;
  if (user?.role !== 'admin') return jsonError(403, 'forbidden', 'No tienes permiso para esto.');
  const body = await parseBody(request, schema);
  if (!body.ok) return body.response;
  const database = await db();
  await setBubbleEnabled(database, user.id, body.data.burbujaNovedades);
  return json({ ok: true, settings: await getSettings(database) });
};

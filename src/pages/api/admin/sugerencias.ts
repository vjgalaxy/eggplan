import type { APIRoute } from 'astro';
import { db } from '../../../lib/server.ts';
import { json, jsonError } from '../../../lib/http.ts';
import { listSuggestions } from '../../../lib/suggestions.ts';

/** Buzón de sugerencias, las más recientes primero. */
export const GET: APIRoute = async ({ locals }) => {
  if (locals.user?.role !== 'admin') return jsonError(403, 'forbidden', 'No tienes permiso para esto.');
  return json({ ok: true, items: await listSuggestions(await db()) });
};

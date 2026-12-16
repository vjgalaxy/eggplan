import type { APIRoute } from 'astro';
import { z } from 'zod';
import { db } from '../../../../lib/server.ts';
import { json, jsonError, parseBody } from '../../../../lib/http.ts';
import { setSuggestionRead } from '../../../../lib/suggestions.ts';

const schema = z.object({ read: z.boolean() });

export const POST: APIRoute = async ({ request, locals, params }) => {
  if (locals.user?.role !== 'admin') return jsonError(403, 'forbidden', 'No tienes permiso para esto.');
  const id = Number(params['id']);
  const notFound = () => jsonError(404, 'not_found', 'Esa sugerencia no existe.');
  if (!Number.isInteger(id) || id <= 0) return notFound();
  const body = await parseBody(request, schema);
  if (!body.ok) return body.response;
  return (await setSuggestionRead(await db(), id, body.data.read)) ? json({ ok: true }) : notFound();
};

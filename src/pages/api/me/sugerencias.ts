import type { APIRoute } from 'astro';
import { z } from 'zod';
import { db } from '../../../lib/server.ts';
import { json, jsonError, parseBody } from '../../../lib/http.ts';
import { createSuggestion } from '../../../lib/suggestions.ts';
import { config } from '../../../data/config.ts';
import { t } from '../../../i18n/es.ts';

const schema = z.object({ cuerpo: z.string().max(config.sugerencias.maxCaracteres * 4) });

const STATUS = { empty: 400, too_long: 400, too_many: 429, blocked: 403 } as const;

export const POST: APIRoute = async ({ request, locals }) => {
  const user = locals.user;
  if (!user) return jsonError(401, 'unauthenticated', 'Tu sesión ha caducado. Vuelve a entrar.');
  const body = await parseBody(request, schema);
  if (!body.ok) return body.response;
  const result = await createSuggestion(await db(), user.id, body.data.cuerpo);
  return result.ok ? json({ ok: true }) : jsonError(STATUS[result.code], result.code, t.sugerencias.errores[result.code]);
};

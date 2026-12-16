import type { APIRoute } from 'astro';
import { z } from 'zod';
import { availableAvatars, db } from '../../../lib/server.ts';
import { json, jsonError, parseBody } from '../../../lib/http.ts';
import { updateProfile } from '../../../lib/auth/service.ts';
import { t } from '../../../i18n/es.ts';

const schema = z.object({ nick: z.string().max(40).optional(), avatar: z.string().min(1).max(100).optional() });

const STATUS = { invalid_avatar: 400, nick_invalid: 400, nick_reserved: 400, nick_taken: 409 } as const;

/** Guarda los cambios de Ajustes: nick y/o avatar (lo que no se envía no cambia). */
export const POST: APIRoute = async ({ request, locals }) => {
  const user = locals.user;
  if (!user) return jsonError(401, 'unauthenticated', 'Tu sesión ha caducado. Vuelve a entrar.');
  const body = await parseBody(request, schema);
  if (!body.ok) return body.response;
  // El avatar solo se acepta de la lista disponible (nunca rutas libres).
  const result = await updateProfile(await db(), user.id, body.data, availableAvatars);
  if (!result.ok) return jsonError(STATUS[result.code], result.code, t.ajustes.errores[result.code]);
  return json({ ok: true, nick: result.nick, avatar: result.avatar });
};

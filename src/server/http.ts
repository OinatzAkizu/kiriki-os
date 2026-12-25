import 'server-only';
import { headers } from 'next/headers';
import { z } from 'zod';
import { currentUser, type User } from './auth';
import { AppError } from './errors';
import { fieldErrors } from './validation';

export const json = (data: unknown, status = 200) => Response.json(data, { status });

export function errorResponse(e: unknown): Response {
  if (e instanceof AppError) return json({ error: e.message, fields: e.fields }, e.status);
  if (e instanceof z.ZodError) return json({ error: 'Revisa los datos marcados.', fields: fieldErrors(e) }, 422);
  if (e instanceof SyntaxError) return json({ error: 'La petición no es JSON válido.' }, 400);
  console.error('[api]', e);
  return json({ error: 'Algo ha fallado en el servidor. Vuelve a intentarlo.' }, 500);
}

/** Las peticiones que modifican datos deben salir de la propia aplicación (CSRF). */
async function sameOrigin(req: Request): Promise<void> {
  if (req.method === 'GET' || req.method === 'HEAD') return;
  const h = await headers();
  const origin = h.get('origin');
  const host = h.get('x-forwarded-host') ?? h.get('host');
  const ok = origin ? URL.canParse(origin) && new URL(origin).host === host : h.get('sec-fetch-site') === 'same-origin';
  if (!ok) throw new AppError(403, 'Petición rechazada: no procede de KIRIKI OS.');
}

type Params = Record<string, string>;
type Ctx = { params: Promise<Params> };

/** Ruta pública: solo comprueba el origen y da formato a los errores. */
export const open = (fn: (req: Request, params: Params) => Promise<Response>) => async (req: Request, ctx: Ctx) => {
  try {
    await sameOrigin(req);
    return await fn(req, (await ctx.params) ?? {});
  } catch (e) {
    return errorResponse(e);
  }
};

/** Ruta con sesión obligatoria. */
export const authed = (fn: (user: User, req: Request, params: Params) => Promise<Response>) =>
  open(async (req, params) => {
    const user = await currentUser();
    if (!user) throw new AppError(401, 'Tu sesión ha caducado. Vuelve a entrar.');
    return fn(user, req, params);
  });

/** Lo que pertenece a la cuenta y no al entorno: no se toca desde la demostración. */
export const owned = (fn: (user: User, req: Request, params: Params) => Promise<Response>) =>
  authed(async (user, req, params) => {
    if (user.demo) throw new AppError(409, 'Estás en la demostración. Vuelve a tus datos para cambiar tu cuenta.');
    return fn(user, req, params);
  });

const uuid = z.uuid();
export function idParam(params: Params, name = 'id'): string {
  const r = uuid.safeParse(params[name]);
  if (!r.success) throw new AppError(404, 'Ese elemento no existe.');
  return r.data;
}

import { z } from 'zod';
import { viewDemo } from '@/server/auth';
import { ctxOf } from '@/server/context';
import { authed, json } from '@/server/http';
import { openDemo, removeDemo } from '@/server/services/demo';

/** Entra en la demostración; la prepara la primera vez. */
export const POST = authed(async (user) => {
  if (!user.demo) await openDemo({ ...ctxOf(user), userId: user.ownerId, name: user.name, theme: user.preferences.theme });
  await viewDemo(true);
  return json({ ok: true }, 201);
});
/** Vuelve a los datos reales. La demostración se conserva. */
export const PATCH = authed(async (_user, req) => {
  z.strictObject({ active: z.literal(false) }).parse(await req.json());
  await viewDemo(false);
  return json({ ok: true });
});
export const DELETE = authed(async (user) => {
  await removeDemo(user.ownerId);
  return json({ ok: true });
});

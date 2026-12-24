import { z } from 'zod';
import { changePassword, passwordSchema } from '@/server/auth';
import { authed, json } from '@/server/http';

const schema = z.strictObject({ password: z.string().min(1, 'Escribe tu contraseña actual.').max(200), next: passwordSchema });
export const POST = authed(async (user, req) => {
  const { password, next } = schema.parse(await req.json());
  await changePassword(user.id, password, next);
  return json({ ok: true });
});

import { z } from 'zod';
import { logout } from '@/server/auth';
import { authed, json } from '@/server/http';
import { deleteAccount } from '@/server/services/account';

export const DELETE = authed(async (user, req) => {
  const { password } = z.strictObject({ password: z.string().min(1, 'Escribe tu contraseña.').max(200) }).parse(await req.json());
  await deleteAccount(user.id, password);
  await logout();
  return json({ ok: true });
});

import { ctxOf } from '@/server/context';
import { AppError } from '@/server/errors';
import { authed, json } from '@/server/http';
import { saveSettings, settingsSchema } from '@/server/services/account';

export const PATCH = authed(async (user, req) => {
  const { preferences, ...profile } = settingsSchema.parse(await req.json());
  if (user.demo && Object.keys(profile).length) throw new AppError(409, 'Estás en la demostración. Vuelve a tus datos para cambiar tu perfil.');
  await saveSettings(ctxOf(user), user, { ...profile, ...(preferences ? { preferences } : {}) });
  return json({ ok: true });
});

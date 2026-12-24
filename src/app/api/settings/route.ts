import { ctxOf } from '@/server/context';
import { authed, json } from '@/server/http';
import { saveSettings, settingsSchema } from '@/server/services/account';

export const PATCH = authed(async (user, req) => {
  await saveSettings(ctxOf(user), user, settingsSchema.parse(await req.json()));
  return json({ ok: true });
});

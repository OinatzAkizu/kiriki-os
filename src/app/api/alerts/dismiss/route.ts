import { z } from 'zod';
import { db, t } from '@/server/db';
import { authed, json } from '@/server/http';

export const POST = authed(async (user, req) => {
  const { key } = z.strictObject({ key: z.string().min(1).max(300) }).parse(await req.json());
  await db.insert(t.alertDismissals).values({ userId: user.id, key }).onConflictDoNothing();
  return json({ ok: true });
});

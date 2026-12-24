import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { dayIn, isDay } from '@/domain/time';
import { ctxOf } from '@/server/context';
import { db, t } from '@/server/db';
import { AppError } from '@/server/errors';
import { authed, idParam, json } from '@/server/http';
import { getRecord } from '@/server/services/records';

const schema = z.strictObject({ date: z.string().refine(isDay), done: z.boolean() });

export const PUT = authed(async (user, req, params) => {
  const { date, done } = schema.parse(await req.json());
  if (date > dayIn(new Date(), user.timezone)) throw new AppError(422, 'No se puede marcar un día futuro.');
  const habit = await getRecord(ctxOf(user), 'habits', idParam(params));
  if (done) await db.insert(t.habitLogs).values({ habitId: habit.id, userId: user.id, date }).onConflictDoNothing();
  else await db.delete(t.habitLogs).where(and(eq(t.habitLogs.habitId, habit.id), eq(t.habitLogs.date, date)));
  return json({ ok: true });
});

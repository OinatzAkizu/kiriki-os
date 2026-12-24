import { isEntityKey } from '@/domain/entities';
import { ctxOf } from '@/server/context';
import { notFound } from '@/server/errors';
import { authed, json } from '@/server/http';
import { createRecord } from '@/server/services/records';

export const POST = authed(async (user, req, { entity = '' }) => {
  if (!isEntityKey(entity)) throw notFound('Ese tipo de dato');
  const row = await createRecord(ctxOf(user), entity, await req.json());
  return json({ id: row.id }, 201);
});

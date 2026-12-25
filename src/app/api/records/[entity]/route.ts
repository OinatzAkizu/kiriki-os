import { isEntityKey } from '@/domain/entities';
import { ctxOf } from '@/server/context';
import { notFound } from '@/server/errors';
import { db } from '@/server/db';
import { authed, idParam, json } from '@/server/http';
import { createRecord } from '@/server/services/records';

export const POST = authed(async (user, req, { entity = '' }) => {
  if (!isEntityKey(entity)) throw notFound('Ese tipo de dato');
  const row = await createRecord(ctxOf(user), entity, await req.json(), db, req.headers.has('idempotency-key') ? idParam({ id: req.headers.get('idempotency-key')! }) : undefined);
  return json({ id: row.id }, 201);
});

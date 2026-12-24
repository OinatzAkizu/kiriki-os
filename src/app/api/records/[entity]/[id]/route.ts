import { isEntityKey, type EntityKey } from '@/domain/entities';
import { ctxOf } from '@/server/context';
import { notFound } from '@/server/errors';
import { authed, idParam, json } from '@/server/http';
import { deleteRecord, updateRecord } from '@/server/services/records';

const keyOf = (entity = ''): EntityKey => {
  if (!isEntityKey(entity)) throw notFound('Ese tipo de dato');
  return entity;
};

export const PATCH = authed(async (user, req, params) => {
  const row = await updateRecord(ctxOf(user), keyOf(params.entity), idParam(params), await req.json());
  return json({ id: row.id });
});
export const DELETE = authed(async (user, _req, params) => {
  await deleteRecord(ctxOf(user), keyOf(params.entity), idParam(params));
  return json({ ok: true });
});

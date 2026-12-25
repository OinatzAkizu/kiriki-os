import { z } from 'zod';
import { json, owned } from '@/server/http';
import { closeDevice } from '@/server/services/devices';

export const DELETE = owned(async (user, req) => {
  const { ref } = z.strictObject({ ref: z.uuid().nullable() }).parse(await req.json());
  return json({ closed: await closeDevice(user, ref) });
});

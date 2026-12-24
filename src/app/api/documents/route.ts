import { ctxOf } from '@/server/context';
import { AppError } from '@/server/errors';
import { authed, json } from '@/server/http';
import { MAX_BYTES, uploadDocument } from '@/server/services/documents';

export const POST = authed(async (user, req) => {
  if (Number(req.headers.get('content-length') ?? 0) > MAX_BYTES + 10_000) throw new AppError(413, 'El archivo supera los 15 MB.');
  const file = (await req.formData()).get('file');
  if (!(file instanceof File)) throw new AppError(422, 'Falta el archivo.');
  const d = await uploadDocument(ctxOf(user), file);
  return json({ id: d.id, name: d.name, status: d.status, error: d.error }, 201);
});

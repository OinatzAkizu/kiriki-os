import { credentialsSchema, login } from '@/server/auth';
import { json, open } from '@/server/http';

export const POST = open(async (req) => {
  await login(credentialsSchema.parse(await req.json()));
  return json({ ok: true });
});

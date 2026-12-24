import { register, registerSchema } from '@/server/auth';
import { json, open } from '@/server/http';

export const POST = open(async (req) => {
  await register(registerSchema.parse(await req.json()));
  return json({ ok: true }, 201);
});

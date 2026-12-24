import { logout } from '@/server/auth';
import { json, open } from '@/server/http';

export const POST = open(async () => {
  await logout();
  return json({ ok: true });
});

import { dayIn } from '@/domain/time';
import { authed } from '@/server/http';
import { exportData } from '@/server/services/account';

export const GET = authed(async (user) => new Response(JSON.stringify(await exportData(user), null, 2), {
  headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'content-disposition': `attachment; filename="kiriki-os-${dayIn(new Date(), user.timezone)}.json"` },
}));

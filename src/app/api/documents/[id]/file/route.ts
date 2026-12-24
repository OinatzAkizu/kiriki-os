import { authed, idParam } from '@/server/http';
import { documentFile } from '@/server/services/documents';

/** Siempre como descarga: un documento subido nunca se ejecuta en el origen de la aplicación. */
export const GET = authed(async (user, _req, params) => {
  const { doc, data } = await documentFile(user.id, idParam(params));
  return new Response(new Uint8Array(data), {
    headers: {
      'content-type': 'application/octet-stream', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; sandbox", 'cache-control': 'private, no-store',
      'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(doc.name)}`,
    },
  });
});

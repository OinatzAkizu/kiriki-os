import { ENTITIES } from '@/domain/entities';
import { authed, json } from '@/server/http';
import { searchDocuments } from '@/server/services/documents';
import { searchRecords } from '@/server/services/records';

export const GET = authed(async (user, req) => {
  const q = (new URL(req.url).searchParams.get('q') ?? '').trim().slice(0, 100);
  if (q.length < 2) return json({ results: [] });
  const [records, docs] = await Promise.all([searchRecords(user.id, q, 4), searchDocuments(user.id, q, 4)]);
  const seen = new Set<string>();
  return json({ results: [
    ...records.map((r) => ({ id: `${r.entity}-${r.id}`, title: r.title, kind: ENTITIES[r.entity].one, href: r.href })),
    ...docs.filter((d) => !seen.has(d.documentId) && seen.add(d.documentId)).map((d) => ({ id: d.documentId, title: d.name, kind: 'documento', href: `/documentos?abrir=${d.documentId}` })),
  ] });
});

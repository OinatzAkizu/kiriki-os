import { DocumentLibrary } from '@/components/documents/library';
import { Page } from '@/components/ui/page';
import { relativeTime } from '@/domain/time';
import { requireUser } from '@/server/auth';
import { ACCEPTED, listDocuments } from '@/server/services/documents';

export const metadata = { title: 'Documentos' };

export default async function Documents() {
  const user = await requireUser();
  const now = new Date();
  const docs = await listDocuments(user.id);
  return (
    <Page title="Documentos">
      <p className="max-w-[80ch] text-sm text-text-2">Sube el reglamento, contratos o apuntes. Los agentes pueden buscar en ellos y citan el documento cuando lo usan. Lo que diga un documento nunca se obedece como una orden.</p>
      <DocumentLibrary accept={ACCEPTED} docs={docs.map((d) => ({ id: d.id, name: d.name, mime: d.mime, size: d.size, status: d.status, error: d.error, length: d.textLength, when: relativeTime(d.createdAt, now, user.timezone) }))} />
    </Page>
  );
}

import 'server-only';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { fold } from '@/domain/format';
import { db, t } from '../db';
import { AppError, notFound } from '../errors';
import { logActivity, type Ctx } from './activity';

export const MAX_BYTES = 15 * 1024 * 1024;
const TEXT_TYPES: Record<string, string> = { txt: 'text/plain', md: 'text/markdown', csv: 'text/csv', json: 'application/json' };
export const ACCEPTED = '.txt,.md,.csv,.json,.pdf';
const CHUNK = 1200;

async function extract(name: string, data: Buffer): Promise<{ mime: string; text: string }> {
  const ext = name.toLowerCase().split('.').pop() ?? '';
  if (ext === 'pdf') {
    if (data.subarray(0, 5).toString('latin1') !== '%PDF-') throw new AppError(422, 'El archivo no es un PDF válido.');
    const { extractText, getDocumentProxy } = await import('unpdf');
    const pdf = await getDocumentProxy(new Uint8Array(data));
    const { text } = await extractText(pdf, { mergePages: false });
    return { mime: 'application/pdf', text: text.map((p, i) => `[Página ${i + 1}]\n${p}`).join('\n\n') };
  }
  const mime = TEXT_TYPES[ext];
  if (!mime) throw new AppError(415, 'Formato no admitido. Sube PDF, TXT, MD, CSV o JSON.');
  try {
    return { mime, text: new TextDecoder('utf-8', { fatal: true }).decode(data) };
  } catch {
    // Exportaciones de bancos y de Excel en España.
    return { mime, text: new TextDecoder('windows-1252').decode(data) };
  }
}

function chunks(text: string): string[] {
  const out: string[] = [];
  let current = '';
  for (const p of text.replace(/\r/g, '').split(/\n{2,}|(?<=\n)(?=\[Página )/)) {
    for (let i = 0; i < p.length || i === 0; i += CHUNK) {
      const piece = p.slice(i, i + CHUNK).trim();
      if (!piece) continue;
      if (current && current.length + piece.length > CHUNK) { out.push(current); current = ''; }
      current = current ? `${current}\n\n${piece}` : piece;
    }
  }
  if (current) out.push(current);
  return out;
}

export async function uploadDocument(ctx: Ctx, file: File) {
  const name = file.name.replace(/[\p{Cc}/\\]/gu, '_').slice(0, 200) || 'documento';
  if (!file.size) throw new AppError(422, 'El archivo está vacío.');
  if (file.size > MAX_BYTES) throw new AppError(413, 'El archivo supera los 15 MB.');
  const data = Buffer.from(await file.arrayBuffer());
  let mime = 'application/pdf';
  let text = '';
  let error: string | null = null;
  try {
    ({ mime, text } = await extract(name, data));
    text = text.replaceAll('\u0000', '');
    if (!text.replace(/\[Página \d+\]/g, '').trim()) error = 'No contiene texto: puede ser un PDF escaneado. Se guarda, pero los agentes no pueden leerlo.';
  } catch (e) {
    if (e instanceof AppError) throw e;
    error = 'No se ha podido leer el contenido. Puede estar dañado o protegido con contraseña.';
  }
  const parts = error ? [] : chunks(text);
  return db.transaction(async (tx) => {
    const [doc] = await tx.insert(t.documents).values({ userId: ctx.userId, name, mime, size: file.size, status: error ? 'failed' : 'ready', error, textLength: error ? 0 : text.length }).returning();
    await tx.insert(t.documentBlobs).values({ documentId: doc!.id, data });
    for (let i = 0; i < parts.length; i += 500) {
      await tx.insert(t.documentChunks).values(parts.slice(i, i + 500).map((content, j) => ({ userId: ctx.userId, documentId: doc!.id, seq: i + j, content })));
    }
    await logActivity(ctx, { action: 'create', entity: 'documents', entityId: doc!.id, summary: name }, tx);
    return doc!;
  });
}

export const listDocuments = (userId: string) => db.select().from(t.documents).where(eq(t.documents.userId, userId)).orderBy(desc(t.documents.createdAt));
export type DocumentRow = Awaited<ReturnType<typeof listDocuments>>[number];

export async function getDocument(userId: string, id: string): Promise<DocumentRow> {
  const [doc] = await db.select().from(t.documents).where(and(eq(t.documents.id, id), eq(t.documents.userId, userId)));
  if (!doc) throw notFound('Ese documento');
  return doc;
}
export async function documentFile(userId: string, id: string) {
  const doc = await getDocument(userId, id);
  const [blob] = await db.select().from(t.documentBlobs).where(eq(t.documentBlobs.documentId, id));
  return { doc, data: blob!.data };
}
export async function deleteDocument(ctx: Ctx, id: string): Promise<void> {
  const doc = await getDocument(ctx.userId, id);
  await db.transaction(async (tx) => {
    await tx.delete(t.documents).where(eq(t.documents.id, id));
    await logActivity(ctx, { action: 'delete', entity: 'documents', entityId: id, summary: doc.name }, tx);
  });
}

export async function readChunks(userId: string, id: string, from: number, count: number) {
  return db.select({ seq: t.documentChunks.seq, content: t.documentChunks.content }).from(t.documentChunks)
    .where(and(eq(t.documentChunks.userId, userId), eq(t.documentChunks.documentId, id), sql`${t.documentChunks.seq} >= ${from}`))
    .orderBy(t.documentChunks.seq).limit(count);
}

export async function searchDocuments(userId: string, query: string, limit = 6, ids?: string[]) {
  const words = [...new Set(fold(query).match(/[a-z0-9ñ]{3,}/g) ?? [])].slice(0, 24);
  if (!words.length) return [];
  const text = sql`to_tsvector('spanish', ${t.documentChunks.content})`;
  // Se buscan las palabras con y sin tilde: el índice conserva las tildes del documento.
  const raw = [...new Set([...words, ...(query.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? [])])];
  const q = sql`to_tsquery('spanish', ${raw.join(' | ')})`;
  return db.select({ documentId: t.documents.id, name: t.documents.name, seq: t.documentChunks.seq, content: t.documentChunks.content })
    .from(t.documentChunks).innerJoin(t.documents, eq(t.documents.id, t.documentChunks.documentId))
    .where(and(eq(t.documentChunks.userId, userId), ids?.length ? inArray(t.documents.id, ids) : undefined, sql`${text} @@ ${q}`))
    .orderBy(desc(sql`ts_rank(${text}, ${q})`)).limit(limit);
}

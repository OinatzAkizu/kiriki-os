import 'server-only';
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { env } from './env';
import { AppError } from './errors';

function key(): Buffer {
  const raw = env().KIRIKI_ENCRYPTION_KEY;
  const buf = raw ? Buffer.from(raw, 'base64') : null;
  if (!buf || buf.length !== 32) {
    throw new AppError(500, 'Falta KIRIKI_ENCRYPTION_KEY en el servidor (32 bytes en base64). Sin ella no se pueden guardar claves de IA.');
  }
  return buf;
}

/** AES-256-GCM. `context` ata el texto cifrado a su dueño: no sirve copiado a otra fila. */
export function encrypt(plain: string, context: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key(), iv).setAAD(Buffer.from(context));
  const data = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return ['v1', iv.toString('base64'), c.getAuthTag().toString('base64'), data.toString('base64')].join('.');
}

export function decrypt(payload: string, context: string): string {
  const [version, iv, tag, data] = payload.split('.');
  if (version !== 'v1' || !iv || !tag || data === undefined) throw new AppError(500, 'La clave guardada está dañada. Vuelve a introducirla.');
  try {
    const d = createDecipheriv('aes-256-gcm', key(), Buffer.from(iv, 'base64')).setAAD(Buffer.from(context));
    d.setAuthTag(Buffer.from(tag, 'base64'));
    return Buffer.concat([d.update(Buffer.from(data, 'base64')), d.final()]).toString('utf8');
  } catch (e) {
    if (e instanceof AppError) throw e;
    throw new AppError(500, 'No se puede leer la clave guardada: KIRIKI_ENCRYPTION_KEY ha cambiado. Vuelve a introducirla.');
  }
}

export const sha256 = (s: string): string => createHash('sha256').update(s).digest('hex');
export const randomToken = (): string => randomBytes(32).toString('base64url');

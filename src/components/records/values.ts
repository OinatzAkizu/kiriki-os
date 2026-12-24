import { ENTITIES, type EntityKey } from '@/domain/entities';
import { localInput } from '@/domain/time';

/** Fila de la base de datos → valores del formulario. Las horas pasan a la zona del usuario. */
export function formValues(entity: EntityKey, row: Record<string, unknown>, tz: string): Record<string, unknown> {
  return Object.fromEntries(Object.keys(ENTITIES[entity].fields).map((k) => [k, row[k] instanceof Date ? localInput(row[k] as Date, tz) : (row[k] ?? null)]));
}

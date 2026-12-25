'use client';
import { Plus } from 'lucide-react';
import type { ReactNode } from 'react';
import { ENTITIES, type EntityKey } from '@/domain/entities';
import { Button } from '../ui/button';
import { useRecords } from './provider';

export function NewButton({ entity, defaults, variant = 'primary', children, size }: { entity: EntityKey; defaults?: Record<string, unknown>; variant?: 'primary' | 'secondary' | 'ghost'; children?: ReactNode; size?: 'sm' | 'md' }) {
  const { create } = useRecords();
  return <Button variant={variant} size={size} icon={<Plus size={14} aria-hidden />} onClick={() => create(entity, defaults)}><span className={variant === 'primary' ? 'max-sm:in-[.page-actions]:sr-only' : undefined}>{children ?? ENTITIES[entity].newLabel}</span></Button>;
}
/** Acción rápida: ocupa toda su celda para acertar con el pulgar. */
export function QuickCreate({ entity }: { entity: EntityKey }) {
  const { create } = useRecords();
  return <button type="button" onClick={() => create(entity)} className="flex min-h-10 items-center max-lg:min-h-11 max-lg:rounded-full max-lg:px-3.5 max-lg:whitespace-nowrap gap-2 rounded-sm border border-line px-2.5 text-left text-sm hover:border-line-strong hover:bg-raised"><Plus size={14} aria-hidden className="shrink-0 text-mark" /><span className="min-w-0 truncate first-letter:uppercase">{ENTITIES[entity].one}</span></button>;
}
export function EditButton({ entity, id, values, children = 'Editar', size = 'sm' }: { entity: EntityKey; id: string; values: Record<string, unknown>; children?: ReactNode; size?: 'sm' | 'md' }) {
  const { edit } = useRecords();
  return <Button size={size} onClick={() => edit(entity, id, values)}>{children}</Button>;
}
/** Una fila entera que abre el editor. */
export function EditRow({ entity, id, values, children, className }: { entity: EntityKey; id: string; values: Record<string, unknown>; children: ReactNode; className?: string }) {
  const { edit } = useRecords();
  return <button type="button" onClick={() => edit(entity, id, values)} className={`block w-full rounded-sm text-left ${className ?? ''}`}>{children}</button>;
}
export function DoneCheck({ id, title, done }: { id: string; title: string; done: boolean }) {
  const { patch } = useRecords();
  return <input type="checkbox" checked={done} aria-label={`Marcar «${title}» como ${done ? 'pendiente' : 'hecha'}`} onChange={() => void patch('tasks', id, { status: done ? 'todo' : 'done' }, done ? 'Tarea pendiente de nuevo.' : 'Tarea hecha.')} className="check hit" />;
}

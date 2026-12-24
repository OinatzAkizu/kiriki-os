'use client';
import { Plus } from 'lucide-react';
import type { ReactNode } from 'react';
import { ENTITIES, type EntityKey } from '@/domain/entities';
import { Button } from '../ui/button';
import { useRecords } from './provider';

export function NewButton({ entity, defaults, variant = 'primary', children, size }: { entity: EntityKey; defaults?: Record<string, unknown>; variant?: 'primary' | 'secondary' | 'ghost'; children?: ReactNode; size?: 'sm' | 'md' }) {
  const { create } = useRecords();
  return <Button variant={variant} size={size} icon={<Plus size={14} aria-hidden />} onClick={() => create(entity, defaults)}>{children ?? ENTITIES[entity].newLabel}</Button>;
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

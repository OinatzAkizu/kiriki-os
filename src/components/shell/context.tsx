'use client';
import { createContext, useContext } from 'react';
import type { AgentKey, ModuleKey } from '@/domain/modules';

export interface AgentOption { key: AgentKey; name: string; role: string; enabled: boolean; queries: { tool: string; label: string }[] }
export interface ShellData {
  user: { name: string; email: string };
  agents: AgentOption[];
  /** Hay un proveedor de IA configurado. */
  aiReady: boolean;
  /** Cosas que esperan una respuesta: la cifra de la bandeja. */
  pending: number;
  demo: boolean;
  /** Compilación con la que se ha pintado esta página y huella de los datos que contiene. */
  build: string;
  mark: string;
  /** Tipos de documento que se pueden subir. */
  accept: string;
}
interface ShellApi extends ShellData { module: ModuleKey; panel: boolean; togglePanel: () => void; openPalette: () => void; theme: string; setTheme: (t: string) => void }
export const ShellCtx = createContext<ShellApi | null>(null);
export const useShell = (): ShellApi => useContext(ShellCtx)!;

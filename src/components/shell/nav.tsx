import {
  BookOpenText, Bot, BrainCircuit, BriefcaseBusiness, CalendarDays, CandlestickChart, FolderKanban, History, Inbox, LayoutDashboard, MessageSquareText, Settings2, Target, Timer, Wallet, type LucideIcon,
} from 'lucide-react';
import type { ModuleKey } from '@/domain/modules';

/** Silbato y tarjetas no existen en la librería: el arbitraje usa un trazado propio con el mismo grosor. */
const Whistle = ({ size = 16, ...p }: { size?: number | string; className?: string }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden {...p}>
    <path d="M13 8H21v4h-3.2A6.5 6.5 0 1 1 9 8.2L13 8Z" /><circle cx="11.5" cy="14.5" r="2" /><path d="M12 5V3M8 5.5 7 4" />
  </svg>
);

export const ICONS: Record<ModuleKey, LucideIcon | typeof Whistle> = {
  home: LayoutDashboard, assistant: MessageSquareText, inbox: Inbox, agents: Bot, finance: Wallet, trading: CandlestickChart, refereeing: Whistle, projects: FolderKanban, business: BriefcaseBusiness,
  calendar: CalendarDays, goals: Target, automations: Timer, memory: BrainCircuit, documents: BookOpenText, activity: History, settings: Settings2,
};
export const GROUPS: { label?: string; items: ModuleKey[] }[] = [
  { items: ['home', 'inbox', 'assistant', 'agents'] },
  { label: 'Áreas', items: ['finance', 'trading', 'refereeing', 'projects', 'business'] },
  { label: 'Planificación', items: ['calendar', 'goals', 'automations'] },
  { label: 'Registro', items: ['memory', 'documents', 'activity'] },
];
/** Segunda tecla del atajo G + letra. */
export const GO: Partial<Record<ModuleKey, string>> = {
  home: 'o', inbox: 'i', assistant: 'a', agents: 'g', finance: 'f', trading: 't', refereeing: 'r', projects: 'p', business: 'n', calendar: 'c', goals: 'b', automations: 'u', memory: 'm', documents: 'd', activity: 'h', settings: 's',
};

/** Cresta de gallo: tres barras de distinta altura sobre su base. */
export const Logo = ({ size = 20 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden fill="var(--mark)">
    <rect x="2" y="8" width="4" height="6" rx="1.5" /><rect x="8" y="2" width="4" height="12" rx="1.5" /><rect x="14" y="5" width="4" height="9" rx="1.5" /><rect x="2" y="15.5" width="16" height="2.5" rx="1.25" />
  </svg>
);

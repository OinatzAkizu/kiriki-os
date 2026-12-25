'use client';
import clsx from 'clsx';
import { LogOut, Menu as MenuIcon, Moon, Minus, PanelLeftClose, PanelLeftOpen, PanelRight, Plus, Search, Sun, SunMoon, Upload } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { ENTITIES, type EntityKey } from '@/domain/entities';
import { MODULES, type ModuleKey } from '@/domain/modules';
import { api, useAction } from '../api';
import { switchDemo } from '../dashboard/widgets';
import { clearDrafts } from '../draft';
import { useRecords } from '../records/provider';
import { Button, IconButton, Kbd, Tooltip } from '../ui/button';
import { Overlay, Sheet } from '../ui/dialog';
import { Menu } from '../ui/menu';
import { useToast } from '../ui/toast';
import { Connection } from './connection';
import { ShellCtx, type ShellData } from './context';
import { GO, GROUPS, ICONS, Logo } from './nav';
import { Palette } from './palette';
import { SidePanel } from './panel';

export function moduleOf(path: string): ModuleKey {
  if (path.startsWith('/ejecuciones')) return 'agents';
  if (path.startsWith('/informes')) return 'automations';
  return (Object.keys(MODULES) as ModuleKey[]).find((k) => k !== 'home' && path.startsWith(MODULES[k].href)) ?? 'home';
}
const remember = (key: string, on: boolean) => { document.cookie = `${key}=${on ? 1 : 0}; path=/; max-age=31536000; samesite=lax`; };
export function useMedia(query: string): boolean {
  return useSyncExternalStore((cb) => { const m = window.matchMedia(query); m.addEventListener('change', cb); return () => m.removeEventListener('change', cb); }, () => window.matchMedia(query).matches, () => false);
}
const CREATE: EntityKey[] = ['transactions', 'tasks', 'events', 'matches', 'trades', 'opportunities', 'goals', 'memories'];
/** Lo que se apunta sobre la marcha ya tiene su botón grande; aquí va el resto. */
const REST = CREATE.filter((k) => k !== 'transactions' && k !== 'trades');
const SHORTCUTS = { gasto: 'expense', ingreso: 'income', operacion: 'trade' } as const;
const CREATE_ICON: Partial<Record<EntityKey, ModuleKey>> = { transactions: 'finance', tasks: 'projects', events: 'calendar', matches: 'refereeing', trades: 'trading', opportunities: 'business', goals: 'goals', memories: 'memory' };

export function Shell({ data, theme: initialTheme, collapsed: initialCollapsed, panel: initialPanel, children }: { data: ShellData; theme: string; collapsed: boolean; panel: boolean; children: ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const records = useRecords();
  const { run, busy } = useAction();
  const toast = useToast();
  const { quick: startQuick } = records;
  const files = useRef<HTMLInputElement>(null);
  const [sending, setSending] = useState(false);
  const current = moduleOf(path);
  const [collapsed, setCollapsed] = useState(initialCollapsed);
  const [panel, setPanel] = useState(initialPanel);
  const [floating, setFloating] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [palette, setPalette] = useState(false);
  const [quick, setQuick] = useState(false);
  const [theme, setThemeState] = useState(initialTheme);
  const wide = useMedia('(min-width: 1280px)');
  // En la pantalla del asistente el panel lateral sobraría.
  const allowed = current !== 'assistant';

  const togglePanel = useCallback(() => {
    if (!window.matchMedia('(min-width: 1280px)').matches) return setFloating((x) => !x);
    setPanel((x) => { remember('kiriki_panel', !x); return !x; });
  }, []);
  const toggleNav = useCallback(() => setCollapsed((x) => { remember('kiriki_nav', !x); return !x; }), []);
  const setTheme = useCallback((t: string) => {
    setThemeState(t);
    document.documentElement.dataset.theme = t;
    void api('/api/settings', 'PATCH', { preferences: { theme: t } }).catch(() => {});
  }, []);

  useEffect(() => {
    let g = 0;
    const key = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      const typing = el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName);
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'k') { e.preventDefault(); setPalette((x) => !x); return; }
      if (mod && e.key.toLowerCase() === 'j') { e.preventDefault(); if (allowed) togglePanel(); return; }
      if (mod && e.key.toLowerCase() === 'b' && !typing) { e.preventDefault(); toggleNav(); return; }
      if (typing || mod || e.altKey || document.querySelector('dialog[open]')) return;
      if (e.key === 'g') { g = Date.now(); return; }
      const to = Date.now() - g < 900 ? (Object.keys(GO) as ModuleKey[]).find((k) => GO[k] === e.key) : undefined;
      if (to) { g = 0; router.push(MODULES[to].href); }
    };
    // Al volver a la pestaña se traen los cambios que hayan hecho los agentes.
    const seen = () => { if (document.visibilityState === 'visible') router.refresh(); };
    window.addEventListener('keydown', key);
    document.addEventListener('visibilitychange', seen);
    return () => { window.removeEventListener('keydown', key); document.removeEventListener('visibilitychange', seen); };
  }, [router, togglePanel, toggleNav, allowed]);
  // Accesos directos del icono de la pantalla de inicio: /?registrar=gasto
  useEffect(() => {
    const url = new URL(window.location.href);
    const kind = SHORTCUTS[url.searchParams.get('registrar') as keyof typeof SHORTCUTS];
    if (!kind) return;
    url.searchParams.delete('registrar');
    window.history.replaceState(null, '', url);
    startQuick(kind);
  }, [startQuick]);
  const upload = async (list: FileList | null) => {
    if (!list?.length) return;
    setSending(true);
    for (const f of [...list].slice(0, 10)) {
      const form = new FormData();
      form.append('file', f);
      try {
        const d = await api<{ name: string; status: string; error: string | null }>('/api/documents', 'POST', form);
        toast(d.status === 'ready' ? `${d.name} está listo.` : `${d.name}: ${d.error}`, d.status !== 'ready');
      } catch (e) { toast(`${f.name}: ${(e as Error).message}`, true); }
    }
    setSending(false);
    setQuick(false);
    if (path === '/documentos') router.refresh(); else router.push('/documentos');
  };
  const [lastPath, setLastPath] = useState(path);
  if (lastPath !== path) { setLastPath(path); setDrawer(false); setFloating(false); setQuick(false); }

  const ctx = useMemo(() => ({ ...data, module: current, panel: panel && allowed, togglePanel, openPalette: () => setPalette(true), theme, setTheme }), [data, current, panel, allowed, togglePanel, theme, setTheme]);
  const nextTheme = theme === 'dark' ? 'light' : theme === 'light' ? 'system' : 'dark';
  const themeName = { dark: 'oscuro', light: 'claro', system: 'del sistema' }[nextTheme];

  const nav = (small: boolean) => (
    <nav aria-label="Principal" className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-2 py-2">
      {[...GROUPS, { items: ['settings' as ModuleKey] }].map((group, i, all) => (
        <div key={i} className={clsx(i === all.length - 1 && 'mt-auto')}>
          {'label' in group && group.label && (small ? <div className="mx-2 mb-2 border-t border-line" /> : <p className="px-2 pb-1 text-2xs text-text-3">{group.label}</p>)}
          <ul className="space-y-px">
            {group.items.map((k) => {
              const Icon = ICONS[k];
              const on = current === k;
              const link = (
                <Link href={MODULES[k].href} aria-current={on ? 'page' : undefined} aria-label={small ? MODULES[k].label : undefined}
                  className={clsx('relative flex h-8 items-center gap-2.5 rounded-sm text-sm transition-colors duration-100 pointer-coarse:h-10', small ? 'w-9 justify-center' : 'px-2', on ? 'bg-raised font-[510] text-text' : 'text-text-2 hover:bg-raised/60 hover:text-text')}>
                  <Icon size={16} strokeWidth={1.75} aria-hidden className={clsx('shrink-0', on && 'text-mark')} />
                  {!small && <span className="min-w-0 flex-1 truncate">{MODULES[k].label}</span>}
                  {k === 'inbox' && data.pending > 0 && (small ? <span className="absolute top-1 right-1 size-1.5 rounded-full bg-warn" /> : <span className="num text-xs text-warn" title="Pendientes de tu respuesta">{data.pending}</span>)}
                </Link>
              );
              return <li key={k}>{small ? <Tooltip label={MODULES[k].label} side="right" className="flex">{link}</Tooltip> : link}</li>;
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
  const bar = (k: ModuleKey, label: string = MODULES[k].label) => {
    const Icon = ICONS[k];
    const on = current === k;
    return (
      <Link href={MODULES[k].href} aria-current={on ? 'page' : undefined} className={clsx('relative flex h-14 flex-1 flex-col items-center justify-center gap-0.5 text-2xs', on ? 'font-[560] text-text' : 'text-text-2')}>
        <span className="relative grid h-6 place-items-center"><Icon size={20} strokeWidth={1.75} aria-hidden className={clsx(on && 'text-mark')} />{k === 'inbox' && data.pending > 0 && <span className="num absolute -top-1 left-3.5 min-w-4 rounded-full bg-warn px-1 text-center text-2xs leading-4 font-[620] text-bg">{data.pending > 9 ? '9+' : data.pending}</span>}</span>{label}
        {k === 'inbox' && data.pending > 0 && <span className="sr-only">, {data.pending} pendientes</span>}
      </Link>
    );
  };
  const account = (small: boolean) => (
    <div className={clsx('flex items-center gap-2 border-t border-line p-2', small && 'flex-col')}>
      {!small && <Link href="/configuracion" className="min-w-0 flex-1 rounded-sm px-2 py-1 hover:bg-raised"><span className="block truncate text-sm">{data.user.name}</span><span className="block truncate text-2xs text-text-3">{data.user.email}</span></Link>}
      <IconButton label="Cerrar sesión" side={small ? 'right' : 'top'} onClick={async () => { await api('/api/auth/logout', 'POST'); clearDrafts(); window.location.assign('/entrar'); }}><LogOut size={15} aria-hidden /></IconButton>
    </div>
  );

  return (
    <ShellCtx.Provider value={ctx}>
      <a href="#contenido" className="sr-only z-50 rounded-sm bg-action px-3 py-2 text-on-action focus:not-sr-only focus:fixed focus:top-2 focus:left-2">Ir al contenido</a>
      <div className="flex h-dvh pt-[env(safe-area-inset-top)]">
        <aside className={clsx('hidden shrink-0 flex-col border-r border-line bg-bg transition-[width] duration-150 md:flex', collapsed ? 'w-[53px]' : 'w-[232px]')}>
          <div className={clsx('flex h-12 shrink-0 items-center', collapsed ? 'justify-center' : 'justify-between pr-2 pl-4')}>
            {!collapsed && <Link href="/" className="flex items-center gap-2 rounded-sm text-sm font-[620] tracking-[-0.01em]"><Logo />KIRIKI OS</Link>}
            <IconButton label={collapsed ? 'Desplegar menú' : 'Plegar menú'} shortcut="Ctrl B" side="right" onClick={toggleNav}>{collapsed ? <PanelLeftOpen size={16} aria-hidden /> : <PanelLeftClose size={16} aria-hidden />}</IconButton>
          </div>
          {nav(collapsed)}{account(collapsed)}
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="flex h-12 shrink-0 items-center gap-1.5 border-b border-line px-3 md:px-6">
            <span className="md:hidden"><IconButton label="Abrir menú" onClick={() => setDrawer(true)}><MenuIcon size={18} aria-hidden /></IconButton></span>
            <button type="button" onClick={() => setPalette(true)} className="flex h-8 min-w-0 flex-1 items-center gap-2 rounded-sm border border-line bg-panel px-2.5 text-left text-sm text-text-3 hover:border-line-strong pointer-coarse:h-10 md:max-w-80">
              <Search size={14} aria-hidden className="shrink-0" /><span className="min-w-0 flex-1 truncate">Buscar o ejecutar</span><span className="hidden sm:block"><Kbd>Ctrl K</Kbd></span>
            </button>
            <div className="ml-auto flex items-center gap-1">
              <span className="max-md:hidden"><Menu label="Crear" items={CREATE.map((k) => ({ label: ENTITIES[k].newLabel, onSelect: () => records.create(k) }))} trigger={(p) => <Button {...p} icon={<Plus size={14} aria-hidden />} aria-label="Crear">Crear</Button>} /></span>
              <span className="max-sm:hidden"><IconButton label={`Cambiar a tema ${themeName}`} onClick={() => setTheme(nextTheme)}>{theme === 'dark' ? <Moon size={16} aria-hidden /> : theme === 'light' ? <Sun size={16} aria-hidden /> : <SunMoon size={16} aria-hidden />}</IconButton></span>
              {allowed && <IconButton label="Asistente y contexto" shortcut="Ctrl J" side="left" aria-pressed={panel} onClick={togglePanel}><PanelRight size={16} aria-hidden /></IconButton>}
            </div>
          </header>
          <Connection build={data.build} mark={data.mark} />
          {data.demo && (
            <div className="flex shrink-0 items-center gap-3 border-b border-line bg-wash px-4 py-1.5 text-xs text-on-wash md:px-6">
              <span className="min-w-0 flex-1">Estás en la demostración.<span className="max-md:hidden"> Los datos son inventados y nada de lo que hagas aquí toca los tuyos.</span></span>
              <button type="button" disabled={busy} onClick={() => void switchDemo(run, 'PATCH')} className="hit shrink-0 rounded-sm font-[560] underline underline-offset-2">Volver a mis datos</button>
              <button type="button" disabled={busy} onClick={() => void switchDemo(run, 'DELETE')} className="hit shrink-0 rounded-sm underline underline-offset-2 max-sm:hidden">Borrar demostración</button>
            </div>
          )}
          <div className="flex min-h-0 flex-1">
            <main id="contenido" tabIndex={-1} className="min-w-0 flex-1 overflow-y-auto outline-none">{children}</main>
            {panel && allowed && wide && <aside aria-label="Asistente y contexto" className="flex w-[320px] shrink-0 flex-col border-l border-line bg-bg"><SidePanel /></aside>}
          </div>
          {/* En el móvil, lo que se hace a diario queda al alcance del pulgar. */}
          <nav aria-label="Accesos rápidos" className="flex shrink-0 border-t border-line bg-bg pb-[env(safe-area-inset-bottom)] md:hidden">
            {bar('home', 'Inicio')}{bar('inbox')}
            <button type="button" onClick={() => setQuick(true)} aria-haspopup="dialog" className="flex h-14 flex-1 flex-col items-center justify-center gap-0.5 text-2xs"><span className="grid h-6 w-10 place-items-center rounded-full bg-action text-on-action"><Plus size={16} aria-hidden /></span>Registrar</button>
            {bar('assistant')}{bar('calendar', 'Agenda')}
          </nav>
        </div>
      </div>

      <Overlay kind="drawer" open={drawer} onClose={() => setDrawer(false)} label="Menú">
        <div className="flex h-12 shrink-0 items-center gap-2 px-4 text-sm font-[620] max-md:mt-[env(safe-area-inset-top)]"><Logo />KIRIKI OS</div>{nav(false)}{account(false)}
      </Overlay>
      <Sheet open={quick} onClose={() => setQuick(false)} title="Registrar">
        <div className="grid grid-cols-3 gap-2">{([['expense', 'Gasto', Minus], ['income', 'Ingreso', Plus], ['trade', 'Operación', ICONS.trading]] as const).map(([k, l, Icon]) => <button key={k} type="button" onClick={() => { setQuick(false); records.quick(k); }} className="flex h-21 flex-col items-start justify-between rounded-md border border-line-strong/60 bg-raised p-3 text-left text-base font-[510]"><Icon size={20} strokeWidth={1.75} aria-hidden className="text-mark" />{l}</button>)}</div>
        <ul className="mt-3 divide-y divide-line">
          {REST.map((k) => { const Icon = ICONS[CREATE_ICON[k] ?? 'home']; return <li key={k}><button type="button" onClick={() => { setQuick(false); records.create(k); }} className="flex min-h-12 w-full items-center gap-3 text-left text-base"><Icon size={18} strokeWidth={1.75} aria-hidden className="shrink-0 text-text-2" />{ENTITIES[k].newLabel}</button></li>; })}
          <li><input ref={files} type="file" multiple hidden accept={data.accept} onChange={(e) => void upload(e.target.files)} /><button type="button" disabled={sending} onClick={() => files.current?.click()} className="flex min-h-12 w-full items-center gap-3 text-left text-base"><Upload size={18} strokeWidth={1.75} aria-hidden className="shrink-0 text-text-2" />{sending ? 'Subiendo y leyendo' : 'Subir documento'}</button></li>
        </ul>
      </Sheet>
      <Overlay kind="sheet" tall open={floating && !wide && allowed} onClose={() => setFloating(false)} label="Asistente y contexto"><SidePanel onClose={() => setFloating(false)} /></Overlay>
      <Palette open={palette} onClose={() => setPalette(false)} />
    </ShellCtx.Provider>
  );
}

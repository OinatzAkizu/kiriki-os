'use client';
import { BellRing, Check, Copy, Monitor, Share, Smartphone, SquarePlus } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { encode } from 'uqr';
import { accessAddress, type Reach } from '@/domain/access';
import { NOTICES, type Notice } from '@/domain/preferences';
import { api, useAction } from '../api';
import { FieldShell } from '../records/form';
import { useInstall } from '../shell/connection';
import { Button } from '../ui/button';
import { ConfirmDialog } from '../ui/dialog';
import { Section, Sheetlike } from '../ui/display';
import { useToast } from '../ui/toast';

const never = () => () => {};
/** Valores que solo existen en el navegador. */
const useBrowser = <T,>(read: () => T, server: T) => useSyncExternalStore(never, read, () => server);

function Qr({ url }: { url: string }) {
  const { size, d } = useMemo(() => { const q = encode(url, { ecc: 'M', border: 3 }); return { size: q.size, d: q.data.flatMap((row, y) => row.flatMap((on, x) => (on ? [`M${x},${y}h1v1h-1z`] : []))).join('') }; }, [url]);
  // Siempre negro sobre blanco: muchas cámaras no leen un código invertido.
  return <svg viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`Código QR que abre ${url}`} shapeRendering="crispEdges" className="size-44 shrink-0 rounded-md"><rect width={size} height={size} fill="#fff" /><path d={d} fill="#000" /></svg>;
}

const REACH: Record<Reach, string> = {
  private: 'Conexión cifrada. Permite instalar la aplicación y recibir avisos.',
  lan: 'Solo funciona en tu wifi y sin cifrar: el teléfono no dejará instalar la aplicación ni recibir avisos. Úsala para una prueba, en una red de confianza.',
  local: 'Esta dirección solo existe en este equipo. Para el móvil hace falta la de Tailscale o la de tu red.',
};

export function OpenElsewhere({ address, locked }: { address: string; locked: boolean }) {
  const { run, busy } = useAction();
  const toast = useToast();
  const proposed = useSearchParams().get('direccion');
  const here = useBrowser(() => window.location.origin, '');
  const start = proposed ?? (address || (accessAddress(here)?.reach === 'local' ? '' : here));
  const [typed, setTyped] = useState<string | null>(null);
  const value = typed ?? start;
  const target = accessAddress(value);
  const bad = value.trim() !== '' && !target;
  return (
    <Sheetlike><Section title="Abrir KIRIKI en otro dispositivo">
      <div className="flex flex-wrap gap-5 pt-1">
        {target && target.reach !== 'local' ? <Qr url={target.url} /> : <div className="grid size-44 shrink-0 place-items-center rounded-md border border-dashed border-line-strong p-4 text-center text-xs text-text-3">Escribe la dirección y aquí saldrá el código</div>}
        <form className="min-w-0 flex-1 basis-64 space-y-3" onSubmit={(e) => { e.preventDefault(); if (target || !value.trim()) void run(async () => { await api('/api/settings', 'PATCH', { preferences: { address: target?.url ?? '' } }); setTyped(target?.url ?? ''); }, 'Dirección guardada.'); }}>
          <FieldShell id="acc-u" label="Dirección" required error={bad ? 'No es válida. Fuera de tu red solo se admite https.' : undefined} help={target ? REACH[target.reach] : 'La que te dio Tailscale, parecida a https://equipo.red.ts.net.'}>
            <input id="acc-u" className="input" inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="https://equipo.red.ts.net" value={value} aria-invalid={bad} onChange={(e) => setTyped(e.target.value)} />
          </FieldShell>
          <div className="flex flex-wrap gap-2">
            {!locked && <Button type="submit" busy={busy} disabled={bad || (target?.url ?? '') === address}>Guardar dirección</Button>}
            {target && <Button variant="ghost" icon={<Copy size={14} aria-hidden />} onClick={() => { const copied = navigator.clipboard?.writeText(target.url); if (copied) copied.then(() => toast('Dirección copiada.'), () => toast('El navegador no deja copiar. Selecciona la dirección a mano.', true)); else toast('El navegador no deja copiar. Selecciona la dirección a mano.', true); }}>Copiar</Button>}
          </div>
          <p className="text-xs text-text-3">El código solo contiene la dirección. Para entrar siguen haciendo falta tu correo y tu contraseña.</p>
        </form>
      </div>
    </Section></Sheetlike>
  );
}

const platform = () => { const s = navigator.userAgent; return /iPhone|iPad/.test(s) || (/Mac/.test(s) && navigator.maxTouchPoints > 1) ? 'ios' : /Android/.test(s) ? 'android' : 'desktop'; };
const Steps = ({ items }: { items: React.ReactNode[] }) => <ol className="list-decimal space-y-1.5 pl-5 text-sm text-text-2 marker:text-text-3">{items.map((x, i) => <li key={i}>{x}</li>)}</ol>;

export function InstallApp() {
  const { ready, installed, install } = useInstall();
  const os = useBrowser(platform, 'desktop');
  const secure = useBrowser(() => window.isSecureContext, true);
  const toast = useToast();
  return (
    <Sheetlike><Section title="Instalar en este dispositivo">
      {installed ? <p className="flex items-center gap-2 text-sm"><Check size={16} aria-hidden className="text-pos" />Estás usando la aplicación instalada.</p>
        : !secure ? <p className="text-sm text-text-2">El navegador solo permite instalar con una conexión cifrada, y esta no lo es. Abre KIRIKI con su dirección de Tailscale (empieza por https) y vuelve aquí.</p>
          : ready ? <div className="flex flex-wrap items-center gap-3"><p className="min-w-0 flex-1 basis-64 text-sm text-text-2">Tendrá su icono en la pantalla de inicio y se abrirá sin la barra del navegador. No ocupa casi espacio y no pasa por ninguna tienda.</p><Button variant="primary" icon={<Smartphone size={15} aria-hidden />} onClick={async () => { if (await install()) toast('KIRIKI ya está en tu pantalla de inicio.'); }}>Instalar KIRIKI</Button></div>
            : os === 'ios' ? <Steps items={['Abre esta página en Safari.', <>Pulsa Compartir <Share size={14} aria-hidden className="inline align-[-2px]" />.</>, <>Elige «Añadir a pantalla de inicio» <SquarePlus size={14} aria-hidden className="inline align-[-2px]" /> y confirma.</>]} />
              : os === 'android' ? <Steps items={['Abre esta página en Chrome.', 'Pulsa el menú de tres puntos, arriba a la derecha.', 'Elige «Instalar aplicación» o «Añadir a pantalla de inicio» y confirma.']} />
                : <p className="text-sm text-text-2">En Chrome o Edge aparece un icono de instalar en la barra de direcciones. En el teléfono, abre KIRIKI con el código de arriba y entra en esta misma página.</p>}
    </Section></Sheetlike>
  );
}

const bytes = (s: string) => Uint8Array.from(atob(s.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));
type Support = 'yes' | 'insecure' | 'install' | 'none';
const support = (): Support => (!window.isSecureContext ? 'insecure' : 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window ? 'yes' : platform() === 'ios' ? 'install' : 'none');

export function Notices({ on, prefs }: { on: boolean; prefs: Record<Notice, boolean> }) {
  const { run, busy } = useAction();
  const can = useBrowser<Support>(support, 'yes');
  const [state, setState] = useState(prefs);
  // El servidor puede creer que están activos y el navegador haber retirado el permiso.
  const [real, setReal] = useState<boolean | null>(null);
  useEffect(() => { if (support() !== 'yes') return; let live = true; void navigator.serviceWorker.getRegistration('/').then((r) => r?.pushManager.getSubscription()).then((s) => { if (live) setReal(!!s && Notification.permission === 'granted'); }).catch(() => {}); return () => { live = false; }; }, []);
  const active = on && real !== false;
  const enable = () => run(async () => {
    if ((await Notification.requestPermission()) !== 'granted') throw new Error('El navegador tiene bloqueados los avisos de KIRIKI. Permítelos en los ajustes del sitio y vuelve a intentarlo.');
    const reg = await navigator.serviceWorker.ready;
    const { key } = await api<{ key: string }>('/api/push');
    // Una suscripción anterior con otra clave impediría crear esta.
    await (await reg.pushManager.getSubscription())?.unsubscribe();
    const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(key) }).catch(() => { throw new Error('El servicio de avisos del navegador no responde. Comprueba la conexión y vuelve a intentarlo.'); });
    const { endpoint, keys } = sub.toJSON();
    await api('/api/push', 'PUT', { endpoint, keys: { p256dh: keys!.p256dh, auth: keys!.auth } });
    setReal(true);
  }, 'Avisos activados en este dispositivo.');
  const disable = () => run(async () => {
    await api('/api/push', 'DELETE');
    await (await (await navigator.serviceWorker.getRegistration('/'))?.pushManager.getSubscription())?.unsubscribe();
    setReal(false);
  }, 'Avisos desactivados en este dispositivo.');
  const toggle = (k: Notice) => { const next = { ...state, [k]: !state[k] }; setState(next); void run(() => api('/api/settings', 'PATCH', { preferences: { notices: next } })); };
  return (
    <Sheetlike><Section title="Avisos">
      <div className="flex flex-wrap items-center gap-3">
        <p className="min-w-0 flex-1 basis-64 text-sm text-text-2">{can === 'insecure' ? 'Los avisos necesitan una conexión cifrada (https).' : can === 'install' ? 'En iPhone y iPad, los avisos solo funcionan con la aplicación instalada en la pantalla de inicio (iOS 16.4 o posterior).' : can === 'none' ? 'Este navegador no admite avisos.' : active ? 'Activados en este dispositivo.' : 'Este dispositivo no recibe avisos. No llevan importes ni nombres: solo dicen que hay algo que mirar.'}</p>
        {can === 'yes' && (active ? <div className="flex gap-2"><Button busy={busy} onClick={() => void run(() => api('/api/push', 'POST'), 'Aviso de prueba enviado.')}>Enviar prueba</Button><Button variant="ghost" disabled={busy} onClick={() => void disable()}>Desactivar</Button></div> : <Button variant="primary" busy={busy} icon={<BellRing size={15} aria-hidden />} onClick={() => void enable()}>Activar avisos</Button>)}
      </div>
      <fieldset className="mt-3 border-t border-line"><legend className="sr-only">Qué avisa</legend>
        <ul className="divide-y divide-line">{(Object.keys(NOTICES) as Notice[]).map((k) => <li key={k}><label className="flex items-start gap-3 py-2.5"><input type="checkbox" className="check mt-0.5" checked={state[k]} onChange={() => toggle(k)} /><span className="text-sm">{NOTICES[k].label}<span className="block text-xs text-text-2">{NOTICES[k].help}</span></span></label></li>)}</ul>
      </fieldset>
      <p className="text-xs text-text-3">Vale para todos tus dispositivos. Los avisos pasan por el servicio del navegador (Google, Mozilla, Microsoft o Apple), cifrados de extremo a extremo.</p>
    </Section></Sheetlike>
  );
}

export interface Device { ref: string; name: string; mobile: boolean; current: boolean; notices: boolean; since: string; seen: string }
export function Devices({ items }: { items: Device[] }) {
  const { run } = useAction();
  const [doomed, setDoomed] = useState<Device | 'all' | null>(null);
  return (
    <Sheetlike><Section title="Dispositivos con la sesión abierta" action={items.length > 1 && <Button size="sm" variant="ghost" onClick={() => setDoomed('all')}>Cerrar las demás</Button>}>
      <ul className="divide-y divide-line">{items.map((d) => { const Icon = d.mobile ? Smartphone : Monitor; return (
        <li key={d.ref} className="flex items-center gap-3 py-2.5">
          <Icon size={18} strokeWidth={1.75} aria-hidden className="shrink-0 text-text-2" />
          <div className="min-w-0 flex-1"><p className="truncate text-sm">{d.name}{d.current && <span className="text-text-2">, este dispositivo</span>}</p><p className="text-xs text-text-3">{d.current ? 'En uso' : `Visto ${d.seen}`}, abierta {d.since}{d.notices ? ', recibe avisos' : ''}</p></div>
          {!d.current && <Button size="sm" onClick={() => setDoomed(d)} aria-label={`Cerrar la sesión de ${d.name}`}>Cerrar sesión</Button>}
        </li>
      ); })}</ul>
      <ConfirmDialog open={!!doomed} title={doomed === 'all' ? 'Cerrar las demás sesiones' : 'Cerrar sesión'} confirm="Cerrar sesión" onClose={() => setDoomed(null)} onConfirm={async () => { const d = doomed!; await run(() => api('/api/devices', 'DELETE', { ref: d === 'all' ? null : d.ref }), 'Sesión cerrada.'); setDoomed(null); }}>{doomed === 'all' ? 'Los demás dispositivos tendrán que volver a entrar y dejarán de recibir avisos.' : `${doomed?.name ?? ''} tendrá que volver a entrar y dejará de recibir avisos.`} Hazlo si has perdido un teléfono; después cambia la contraseña.</ConfirmDialog>
    </Section></Sheetlike>
  );
}

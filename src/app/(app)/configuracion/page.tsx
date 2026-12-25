import { AccountData, PasswordForm, ProfileForm, Providers } from '@/components/settings/settings';
import { Devices, InstallApp, Notices, OpenElsewhere } from '@/components/settings/mobile';
import { NOTICES, wants, type Notice } from '@/domain/preferences';
import { Section, Sheetlike } from '@/components/ui/display';
import { Page, viewOf, type Search } from '@/components/ui/page';
import { capabilitiesStale } from '@/server/ai/evaluate';
import { relativeTime } from '@/domain/time';
import { listProviders } from '@/server/ai';
import { requireUser } from '@/server/auth';
import { findDemo } from '@/server/services/demo';
import { listDevices } from '@/server/services/devices';

export const metadata = { title: 'Configuración' };
const TABS = [{ key: 'cuenta', label: 'Cuenta' }, { key: 'movil', label: 'Móvil y dispositivos' }, { key: 'ia', label: 'Modelos de IA' }, { key: 'datos', label: 'Datos y privacidad' }];

export default async function Settings({ searchParams }: { searchParams: Search }) {
  const user = await requireUser();
  const view = await viewOf(searchParams, TABS);
  const [providers, demo] = await Promise.all([listProviders(user.id), findDemo(user.ownerId)]);
  const now = new Date();
  const devices = view === 'movil' ? await listDevices(user) : [];
  return (
    <Page title="Configuración" tabs={TABS} view={view} base="/configuracion">
      <div className="max-w-[820px] space-y-4">
        {view === 'cuenta' && <><Sheetlike><Section title="Perfil"><ProfileForm locked={user.demo} user={{ name: user.name, email: user.email, timezone: user.timezone, currency: user.currency, theme: user.preferences.theme ?? 'dark' }} zones={Intl.supportedValuesOf('timeZone')} /></Section></Sheetlike>{!user.demo && <Sheetlike><Section title="Contraseña"><PasswordForm /></Section></Sheetlike>}</>}
        {view === 'movil' && <>
          <OpenElsewhere address={user.preferences.address ?? ''} locked={user.demo} />
          <InstallApp />
          {user.demo ? <Sheetlike><Section title="Avisos y dispositivos"><p className="text-sm text-text-2">Estás en la demostración. Vuelve a tus datos para configurar los avisos y ver tus sesiones.</p></Section></Sheetlike> : <>
            <Notices on={devices.some((d) => d.current && d.notices)} prefs={Object.fromEntries((Object.keys(NOTICES) as Notice[]).map((k) => [k, wants(user.preferences, k)])) as Record<Notice, boolean>} />
            <Devices items={devices.map((d) => ({ ref: d.ref, name: d.name, mobile: d.mobile, current: d.current, notices: d.notices, since: relativeTime(d.createdAt, now, user.timezone), seen: relativeTime(d.lastSeenAt, now, user.timezone) }))} />
          </>}
        </>}
        {view === 'ia' && <Providers locked={user.demo} items={providers.map((p) => ({ id: p.id, kind: p.kind, label: p.label, baseUrl: p.baseUrl, model: p.model, effort: p.effort, isDefault: p.isDefault, hasKey: p.hasKey, keyHint: p.keyHint, report: p.capabilities, stale: capabilitiesStale(p.capabilities, now), checked: p.checkedAt ? relativeTime(p.checkedAt, now, user.timezone) : null }))} />}
        {view === 'datos' && <AccountData demo={user.demo ? 'inside' : demo ? 'ready' : 'none'} />}
      </div>
    </Page>
  );
}

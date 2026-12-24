import { AccountData, PasswordForm, ProfileForm, Providers } from '@/components/settings/settings';
import { Section, Sheetlike } from '@/components/ui/display';
import { Page, viewOf, type Search } from '@/components/ui/page';
import { relativeTime } from '@/domain/time';
import { listProviders } from '@/server/ai';
import { requireUser } from '@/server/auth';
import { hasDemo } from '@/server/services/demo';

export const metadata = { title: 'Configuración' };
const TABS = [{ key: 'cuenta', label: 'Cuenta' }, { key: 'ia', label: 'Modelos de IA' }, { key: 'datos', label: 'Datos y privacidad' }];

export default async function Settings({ searchParams }: { searchParams: Search }) {
  const user = await requireUser();
  const view = await viewOf(searchParams, TABS);
  const [providers, demo] = await Promise.all([listProviders(user.id), hasDemo(user.id)]);
  const now = new Date();
  return (
    <Page title="Configuración" tabs={TABS} view={view} base="/configuracion">
      <div className="max-w-[820px] space-y-4">
        {view === 'cuenta' && <><Sheetlike><Section title="Perfil"><ProfileForm user={{ name: user.name, email: user.email, timezone: user.timezone, currency: user.currency, theme: user.preferences.theme ?? 'dark' }} zones={Intl.supportedValuesOf('timeZone')} /></Section></Sheetlike><Sheetlike><Section title="Contraseña"><PasswordForm /></Section></Sheetlike></>}
        {view === 'ia' && <Providers items={providers.map((p) => ({ id: p.id, kind: p.kind, label: p.label, baseUrl: p.baseUrl, model: p.model, effort: p.effort, isDefault: p.isDefault, hasKey: p.hasKey, keyHint: p.keyHint, checkError: p.checkError, checked: p.checkedAt ? relativeTime(p.checkedAt, now, user.timezone) : null }))} />}
        {view === 'datos' && <AccountData demo={demo} />}
      </div>
    </Page>
  );
}

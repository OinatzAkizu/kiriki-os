import Link from 'next/link';
import { AutomationControls, ReportButtons } from '@/components/automations/controls';
import { EditRow, NewButton } from '@/components/records/buttons';
import { OpenFromUrl } from '@/components/records/table';
import { formValues } from '@/components/records/values';
import { Empty, Section, Sheetlike, Status } from '@/components/ui/display';
import { Page, viewOf, type Search } from '@/components/ui/page';
import { agentName } from '@/domain/modules';
import { describeSchedule, REPORT_TYPES, type ReportType } from '@/domain/schedule';
import { formatDateTime, relativeTime } from '@/domain/time';
import { requireUser } from '@/server/auth';
import { listAutomations } from '@/server/services/automations';
import { listReports } from '@/server/services/reports';

export const metadata = { title: 'Automatizaciones' };
const EXAMPLES = [
  { name: 'Briefing diario', kind: 'report', reportType: 'daily', frequency: 'daily', time: '07:30', text: 'Agenda, tareas y avisos cada mañana, sin IA.' },
  { name: 'Cierre semanal', kind: 'agent', agentKey: 'kiriki', frequency: 'weekly', weekday: 7, time: '21:00', prompt: 'Analiza mis resultados financieros, deportivos, profesionales y de trading de esta semana, compáralos con mis objetivos y elabora un plan para la siguiente semana.', text: 'Los domingos a las 21:00, KIRIKI coordina a los especialistas y prepara el plan de la semana.' },
  { name: 'Informe financiero', kind: 'report', reportType: 'finance', frequency: 'monthly', monthDay: 1, time: '08:00', text: 'El día 1, ingresos, gastos y previsión del mes.' },
];

export default async function Automations({ searchParams }: { searchParams: Search }) {
  const user = await requireUser();
  const [list, reports] = await Promise.all([listAutomations(user.id), listReports(user.id)]);
  const unread = reports.filter((r) => !r.readAt).length;
  const TABS = [{ key: 'programadas', label: 'Programadas' }, { key: 'informes', label: 'Informes', count: unread }];
  const view = await viewOf(searchParams, TABS);
  const now = new Date();
  const tz = user.timezone;
  return (
    <Page title="Automatizaciones" tabs={TABS} view={view} base="/automatizaciones" actions={<NewButton entity="automations" />}>
      {view === 'programadas' && <>
        <OpenFromUrl entity="automations" rows={list.map((a) => ({ id: a.id, record: formValues('automations', a, tz) }))} />
        {list.length > 0 && <Sheetlike><ul className="divide-y divide-line">{list.map((a) => (
          <li key={a.id} className="flex flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
            <div className="min-w-0 flex-1 basis-60"><EditRow entity="automations" id={a.id} values={formValues('automations', a, tz)}><span className="block truncate text-base font-[510] hover:underline">{a.name}</span></EditRow><p className="text-sm text-text-2">{describeSchedule(a)}. {a.kind === 'agent' ? `Encargo para ${agentName(a.agentKey)}` : REPORT_TYPES[a.reportType as ReportType]}</p>{a.lastStatus === 'failed' && <p className="text-xs text-neg">{a.lastError}</p>}</div>
            <div className="basis-44 text-xs text-text-2">{a.lastRunAt ? <Status tone={a.lastStatus === 'failed' ? 'neg' : a.lastStatus === 'done' ? 'pos' : 'info'}>{a.lastStatus === 'failed' ? 'Falló' : a.lastStatus === 'done' ? 'Completada' : 'En curso'} {relativeTime(a.lastRunAt, now, tz)}</Status> : 'Aún no se ha ejecutado'}<span className="block">{a.enabled && a.nextRunAt ? `Próxima: ${formatDateTime(a.nextRunAt, tz)}` : 'En pausa'}</span></div>
            <AutomationControls id={a.id} name={a.name} enabled={a.enabled} />
          </li>
        ))}</ul></Sheetlike>}
        <Sheetlike><Section title={list.length ? 'Añadir otra' : 'Empieza con una de estas'}><ul className="divide-y divide-line">{EXAMPLES.filter((e) => !list.some((a) => a.name === e.name)).map(({ text, ...e }) => <li key={e.name} className="flex flex-wrap items-center gap-3 py-2.5"><div className="min-w-0 flex-1 basis-64"><h3 className="text-sm">{e.name}</h3><p className="text-sm text-text-2">{text}</p></div><NewButton entity="automations" variant="secondary" size="sm" defaults={e}>Configurar</NewButton></li>)}</ul></Section></Sheetlike>
        <p className="text-xs text-text-3">Las horas siguen tu zona horaria, {tz}. Las automatizaciones se ejecutan mientras el servidor de KIRIKI OS está encendido.</p>
      </>}
      {view === 'informes' && <>
        <Sheetlike><Section title="Generar ahora" note="Se calculan con tus datos, sin IA"><ReportButtons /></Section></Sheetlike>
        <Sheetlike>{reports.length ? <ul className="divide-y divide-line">{reports.map((r) => <li key={r.id} className="relative flex items-start gap-3 px-4 py-3 hover:bg-raised/60"><span aria-hidden className={`mt-2 size-1.5 shrink-0 rounded-full ${r.readAt ? 'bg-transparent' : 'bg-info'}`} /><div className="min-w-0 flex-1"><Link href={`/informes/${r.id}`} className={`text-sm after:absolute after:inset-0 ${r.readAt ? '' : 'font-[560]'}`}>{r.title}{!r.readAt && <span className="sr-only"> (sin leer)</span>}</Link><p className="line-clamp-2 text-sm text-text-2">{r.summary}</p></div><time className="shrink-0 text-xs text-text-3">{relativeTime(r.createdAt, now, tz)}</time></li>)}</ul> : <Empty title="Sin informes">Genera uno ahora o programa una automatización.</Empty>}</Sheetlike>
      </>}
    </Page>
  );
}

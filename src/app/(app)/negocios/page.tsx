import { QuoteCalculator } from '@/components/business/quote';
import { EditRow, NewButton } from '@/components/records/buttons';
import { DataTable } from '@/components/records/table';
import { formValues } from '@/components/records/values';
import { Empty, Figures, Sheetlike } from '@/components/ui/display';
import { Page, viewOf, type Search } from '@/components/ui/page';
import { OPPORTUNITY_KINDS, STAGES } from '@/domain/entities';
import { money, percent, plural, round2, sum } from '@/domain/format';
import { dayIn, relativeDay } from '@/domain/time';
import { requireUser } from '@/server/auth';
import { ctxOf } from '@/server/context';
import { loadBusiness } from '@/server/services/business';

export const metadata = { title: 'Negocios' };
const TABS = [{ key: 'cartera', label: 'Cartera' }, { key: 'presupuesto', label: 'Presupuesto' }];

export default async function Business({ searchParams }: { searchParams: Search }) {
  const user = await requireUser();
  const view = await viewOf(searchParams, TABS);
  const d = await loadBusiness(ctxOf(user));
  const cur = user.currency;
  const today = dayIn(new Date(), user.timezone);
  return (
    <Page title="Negocios" tabs={TABS} view={view} base="/negocios" actions={<NewButton entity="opportunities" />}>
      {view === 'presupuesto' && <QuoteCalculator />}
      {view === 'cartera' && (!d.all.length ? <Sheetlike><Empty title="Sin oportunidades" action={<NewButton entity="opportunities" />}>Una idea por validar, un cliente potencial o un encargo. Al cobrarla, el ingreso pasa solo a Finanzas.</Empty></Sheetlike> : <>
        <Sheetlike><Figures items={[
          { label: 'En cartera', value: money(d.potential, cur), note: plural(d.open.length, 'oportunidad abierta', 'oportunidades abiertas') }, { label: 'Ponderado por probabilidad', value: money(d.weighted, cur), note: d.withoutOdds ? `${plural(d.withoutOdds, 'oportunidad', 'oportunidades')} sin probabilidad no ${d.withoutOdds === 1 ? 'suma' : 'suman'}` : undefined },
          { label: 'Ganado sin cobrar', value: money(d.toCollect, cur) }, { label: 'Cobrado', value: money(d.collected, cur), note: 'Ya está en Finanzas' }, { label: 'Tasa de cierre', value: d.winRate === null ? '–' : percent(d.winRate, 0), note: 'Ganadas entre cerradas' },
        ]} /></Sheetlike>
        <div className="-mx-4 overflow-x-auto px-4 md:mx-0 md:px-0">
          <div className="hairline-grid min-w-[880px] grid-cols-4 overflow-hidden rounded-lg border border-line">
            {(['idea', 'validating', 'proposal', 'won'] as const).map((s) => { const list = d.all.filter((o) => o.stage === s); const total = sum(list.map((o) => o.value ?? 0)); return (
              <section key={s} className="min-h-44 p-3">
                <h2 className="flex items-baseline gap-2 text-sm">{STAGES[s]}<span className="num text-xs text-text-3">{list.length}</span>{total > 0 && <span className="num ml-auto text-xs text-text-2">{money(total, cur, { decimals: 0 })}</span>}</h2>
                <ul className="mt-2 space-y-1.5">{list.map((o) => <li key={o.id}><EditRow entity="opportunities" id={o.id} values={formValues('opportunities', o, user.timezone)} className="border border-line bg-bg p-2.5 hover:border-line-strong"><span className="block text-sm font-[510]">{o.name}</span><span className="num mt-0.5 block text-xs text-text-2">{o.value ? money(o.value, cur, { decimals: 0 }) : 'Sin importe'}{o.probability !== null && s !== 'won' ? `, ${o.probability} %` : ''}{s === 'won' ? (o.paidAt ? ', cobrada' : ', sin cobrar') : ''}</span>{o.nextAction && <span className={`mt-1.5 block text-xs ${o.nextActionDate && o.nextActionDate < today ? 'text-warn' : 'text-text-2'}`}>{o.nextAction}{o.nextActionDate && `, ${relativeDay(o.nextActionDate, today)}`}</span>}</EditRow></li>)}</ul>
              </section>
            ); })}
          </div>
        </div>
        <Sheetlike><DataTable entity="opportunities" label="Oportunidades" empty={null} filters={[{ key: 'stage', label: 'Fase', options: Object.entries(STAGES).map(([value, label]) => ({ value, label })) }, { key: 'kind', label: 'Tipo', options: Object.entries(OPPORTUNITY_KINDS).map(([value, label]) => ({ value, label })) }]}
          columns={[{ key: 'name', label: 'Oportunidad' }, { key: 'stage', label: 'Fase' }, { key: 'kind', label: 'Tipo', minor: true }, { key: 'next', label: 'Siguiente paso', minor: true }, { key: 'value', label: 'Ingreso', format: 'money' }, { key: 'margin', label: 'Margen estimado', format: 'money', minor: true }]}
          rows={d.all.map((o) => ({ id: o.id, title: o.name, muted: o.stage === 'lost', record: formValues('opportunities', o, user.timezone), cells: { name: { v: o.name, sub: o.contactName ?? undefined }, stage: { v: o.stage, text: STAGES[o.stage as keyof typeof STAGES], status: true, tone: o.stage === 'won' ? 'pos' : o.stage === 'proposal' ? 'info' : 'muted' }, kind: { v: o.kind, text: OPPORTUNITY_KINDS[o.kind as keyof typeof OPPORTUNITY_KINDS] }, next: { v: o.nextActionDate, text: o.nextAction ?? '–', sub: o.nextActionDate ? relativeDay(o.nextActionDate, today) : undefined }, value: o.value, margin: o.value !== null && o.cost !== null ? round2(o.value - o.cost) : null } }))} /></Sheetlike>
      </>)}
    </Page>
  );
}

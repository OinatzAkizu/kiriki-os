import { HabitGrid } from '@/components/goals/habits';
import { EditRow, NewButton } from '@/components/records/buttons';
import { OpenFromUrl } from '@/components/records/table';
import { formValues } from '@/components/records/values';
import { Empty, Progress, Sheetlike, Status } from '@/components/ui/display';
import { Page, viewOf, type Search } from '@/components/ui/page';
import type { Tone } from '@/domain/blocks';
import { GOAL_AREAS, GOAL_METRICS, GOAL_STATUS } from '@/domain/entities';
import { money, number, percent } from '@/domain/format';
import { PACE_LABEL, type GoalProgress } from '@/domain/goals';
import { addDays, dayIn, dayRange, formatDay, relativeDay } from '@/domain/time';
import { requireUser } from '@/server/auth';
import { ctxOf } from '@/server/context';
import { loadGoals, loadHabits } from '@/server/services/goals';

export const metadata = { title: 'Objetivos' };
const TABS = [{ key: 'objetivos', label: 'Objetivos' }, { key: 'habitos', label: 'Hábitos' }];
const TONE: Record<GoalProgress['pace'], Tone> = { done: 'pos', ahead: 'pos', onTrack: 'info', behind: 'warn', overdue: 'neg', noDeadline: 'muted' };
const MONEY = ['net_worth', 'liquid', 'account_balance', 'referee_income', 'trading_net', 'business_won'];
const RANK: Record<string, number> = { high: 0, normal: 1, low: 2 };

export default async function Goals({ searchParams }: { searchParams: Search }) {
  const user = await requireUser();
  const ctx = ctxOf(user);
  const view = await viewOf(searchParams, TABS);
  const today = dayIn(new Date(), ctx.tz);
  const [goals, habits] = await Promise.all([loadGoals(ctx), loadHabits(ctx)]);
  const val = (metric: string, v: number) => (MONEY.includes(metric) ? money(v, user.currency, { decimals: 0 }) : metric === 'trading_r' ? `${number(v, 1)} R` : number(v));
  const areas = (Object.keys(GOAL_AREAS) as (keyof typeof GOAL_AREAS)[]).map((a) => ({ a, list: goals.filter((g) => g.area === a && g.status === 'active').sort((x, y) => RANK[x.priority]! - RANK[y.priority]!) })).filter((x) => x.list.length);
  const closed = goals.filter((g) => g.status !== 'active');
  return (
    <Page title="Objetivos" tabs={TABS} view={view} base="/objetivos" actions={<NewButton entity={view === 'habitos' ? 'habits' : 'goals'} />}>
      {view === 'objetivos' && <>
        <OpenFromUrl entity="goals" rows={goals.map((g) => ({ id: g.id, record: formValues('goals', g, ctx.tz) }))} />
        {!goals.length && <Sheetlike><Empty title="Sin objetivos" action={<NewButton entity="goals" />}>Los que se miden con tus datos, como ahorro, partidos o R acumuladas, avanzan solos. La marca de la barra indica el plazo consumido.</Empty></Sheetlike>}
        {areas.map(({ a, list }) => (
          <section key={a}><h2 className="mb-2 text-sm">{GOAL_AREAS[a]}</h2><Sheetlike><ul className="divide-y divide-line">{list.map((g) => (
            <li key={g.id}><EditRow entity="goals" id={g.id} values={formValues('goals', g, ctx.tz)} className="px-4 py-3 hover:bg-raised/60"><span className="grid items-center gap-x-6 gap-y-2 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_170px]">
              <span className="min-w-0"><span className="block truncate text-base font-[510]">{g.title}</span><span className="block truncate text-xs text-text-3">{g.metric === 'manual' ? 'Actualización manual' : GOAL_METRICS[g.metric as keyof typeof GOAL_METRICS]}</span></span>
              <span><span className="num mb-1.5 flex justify-between gap-3 text-sm"><span>{val(g.metric, g.progress.current)} <span className="text-text-3">de {val(g.metric, g.target)}</span></span><span>{percent(g.progress.ratio, 0)}</span></span><Progress value={g.progress.ratio} marker={g.progress.elapsed} label={g.title} tone={['behind', 'overdue'].includes(g.progress.pace) ? 'warn' : 'mark'} /></span>
              <span className="md:text-right"><Status tone={TONE[g.progress.pace]}>{PACE_LABEL[g.progress.pace]}</Status><span className="ml-2 text-xs text-text-3 md:ml-0 md:block">{g.dueDate ? `Hasta el ${formatDay(g.dueDate)}` : 'Sin fecha límite'}</span></span>
            </span></EditRow></li>
          ))}</ul></Sheetlike></section>
        ))}
        {closed.length > 0 && <section><h2 className="mb-2 text-sm">Cerrados</h2><Sheetlike><ul className="divide-y divide-line">{closed.map((g) => <li key={g.id}><EditRow entity="goals" id={g.id} values={formValues('goals', g, ctx.tz)} className="px-4 py-2.5 hover:bg-raised/60"><span className="flex gap-3 text-sm text-text-2"><span className="min-w-0 flex-1 truncate">{g.title}</span><span>{GOAL_STATUS[g.status as keyof typeof GOAL_STATUS]}</span></span></EditRow></li>)}</ul></Sheetlike></section>}
      </>}
      {view === 'habitos' && (habits.length ? <HabitGrid days={dayRange(addDays(today, -13), today)} habits={habits.map((h) => ({ id: h.id, name: h.name, archived: h.archived, weeklyTarget: h.weeklyTarget, thisWeek: h.thisWeek, streak: h.streak, days: h.days.filter((d) => d >= addDays(today, -13)), record: formValues('habits', h, ctx.tz) }))} /> : <Sheetlike><Empty title="Sin hábitos" action={<NewButton entity="habits" />}>Marca los días que lo cumples. La racha cuenta semanas completas, así un mal día no la rompe.</Empty></Sheetlike>)}
      {view === 'objetivos' && goals.some((g) => g.status === 'active' && g.dueDate && g.dueDate < today) && <p className="text-xs text-text-3">Hay objetivos con el plazo vencido {relativeDay(goals.find((g) => g.dueDate && g.dueDate < today)!.dueDate!, today)}: ciérralos o amplía la fecha.</p>}
    </Page>
  );
}

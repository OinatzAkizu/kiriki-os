import { ExternalLink } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { z } from 'zod';
import { DoneCheck, EditButton, EditRow, NewButton } from '@/components/records/buttons';
import { formValues } from '@/components/records/values';
import { Empty, Progress, Section, Sheetlike, Status } from '@/components/ui/display';
import { Page } from '@/components/ui/page';
import { MILESTONE_STATUS, PRIORITIES, PROJECT_KINDS, PROJECT_STATUS, STAGES, TASK_KINDS, TASK_STATUS } from '@/domain/entities';
import { dayIn, formatDay, relativeDay, relativeTime } from '@/domain/time';
import { requireUser } from '@/server/auth';
import { ctxOf } from '@/server/context';
import { activityText, actorName } from '@/server/services/activity-text';
import { loadProject, prioritize } from '@/server/services/projects';

export const metadata = { title: 'Proyecto' };

export default async function Project({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const d = await loadProject(ctxOf(user), id).catch(() => null);
  if (!d) notFound();
  const { project: p, tasks, milestones } = d;
  const today = dayIn(new Date(), user.timezone);
  const now = new Date();
  const groups = [...milestones.map((m) => ({ id: m.id, m, tasks: tasks.filter((k) => k.milestoneId === m.id) })), { id: 'none', m: null, tasks: tasks.filter((k) => !k.milestoneId) }];
  const facts: [string, React.ReactNode][] = [['Estado', PROJECT_STATUS[p.status as keyof typeof PROJECT_STATUS]], ['Tipo', PROJECT_KINDS[p.kind as keyof typeof PROJECT_KINDS]], ['Prioridad', PRIORITIES[p.priority as keyof typeof PRIORITIES]], ['Inicio', p.startDate ? formatDay(p.startDate) : '–'], ['Fecha objetivo', p.dueDate ? formatDay(p.dueDate) : '–'], ['Errores abiertos', p.openBugs]];
  return (
    <Page title={p.name} back={{ href: '/proyectos', label: 'Proyectos' }} actions={<><EditButton size="md" entity="projects" id={p.id} values={formValues('projects', p, user.timezone)}>Editar proyecto</EditButton><NewButton entity="milestones" variant="secondary" defaults={{ projectId: p.id }} /><NewButton entity="tasks" defaults={{ projectId: p.id, milestoneId: p.next?.id ?? null }} /></>}>
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0 space-y-4">
          {!tasks.length && !milestones.length && <Sheetlike><Empty title="Aún no hay hoja de ruta" action={<><NewButton entity="milestones" defaults={{ projectId: p.id }} /><NewButton entity="tasks" variant="secondary" defaults={{ projectId: p.id }} /></>}>Divide el proyecto en versiones y asigna tareas a cada una. El agente de programación puede ayudarte.</Empty></Sheetlike>}
          {groups.filter((g) => g.m || g.tasks.length).map((g) => { const done = g.tasks.filter((k) => k.status === 'done').length; return (
            <Sheetlike key={g.id}>
              <header className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line px-4 py-2.5">
                {g.m ? <EditRow entity="milestones" id={g.m.id} values={formValues('milestones', g.m, user.timezone)} className="!w-auto min-w-0"><h2 className="truncate text-sm hover:underline">{[g.m.version, g.m.title].filter(Boolean).join(', ')}</h2></EditRow> : <h2 className="text-sm">Sin versión asignada</h2>}
                {g.m && <Status tone={g.m.status === 'done' ? 'pos' : g.m.status === 'active' ? 'info' : 'muted'}>{MILESTONE_STATUS[g.m.status as keyof typeof MILESTONE_STATUS]}</Status>}
                {g.m?.dueDate && <span className={`text-xs ${g.m.dueDate < today && g.m.status !== 'done' ? 'text-neg' : 'text-text-2'}`}>{relativeDay(g.m.dueDate, today)}</span>}
                {g.tasks.length > 0 && <div className="ml-auto flex w-36 items-center gap-2"><div className="flex-1"><Progress value={done / g.tasks.length} label="Avance de la versión" /></div><span className="num text-xs text-text-2">{done}/{g.tasks.length}</span></div>}
              </header>
              {g.m?.notes && <p className="px-4 pt-2.5 text-sm whitespace-pre-line text-text-2">{g.m.notes}</p>}
              {g.tasks.length ? <ul className="divide-y divide-line px-4 py-1">{[...prioritize(g.tasks.filter((k) => k.status !== 'done'), today), ...g.tasks.filter((k) => k.status === 'done')].map((k) => <li key={k.id} className="flex items-center gap-2.5 py-1.5"><DoneCheck id={k.id} title={k.title} done={k.status === 'done'} /><EditRow entity="tasks" id={k.id} values={formValues('tasks', k, user.timezone)} className="min-w-0 flex-1"><span className={`block truncate text-sm ${k.status === 'done' ? 'text-text-3 line-through' : 'hover:underline'}`}>{k.title}</span></EditRow>{k.kind !== 'task' && <span className={`max-sm:hidden text-xs ${k.kind === 'bug' && k.status !== 'done' ? 'text-neg' : 'text-text-3'}`}>{TASK_KINDS[k.kind as keyof typeof TASK_KINDS]}</span>}{k.status === 'doing' && <Status tone="info" className="max-sm:hidden">{TASK_STATUS.doing}</Status>}{k.dueDate && k.status !== 'done' && <span className={`shrink-0 text-xs ${k.dueDate < today ? 'text-neg' : 'text-text-2'}`}>{relativeDay(k.dueDate, today)}</span>}</li>)}</ul> : <p className="px-4 py-3 text-sm text-text-2">Sin tareas en esta versión.</p>}
            </Sheetlike>
          ); })}
        </div>
        <Sheetlike className="hairline-grid min-w-0">
          <Section title="Ficha">{p.description && <p className="mb-3 text-sm whitespace-pre-line">{p.description}</p>}<dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">{facts.map(([k, v]) => <div key={k} className="contents"><dt className="text-text-2">{k}</dt><dd className="num text-right">{v}</dd></div>)}</dl>{p.repoUrl && <a href={p.repoUrl} target="_blank" rel="noreferrer noopener" className="mt-3 inline-flex items-center gap-1 text-sm underline underline-offset-2">Abrir repositorio<ExternalLink size={13} aria-hidden /></a>}</Section>
          {d.opportunities.length > 0 && <Section title="Negocios vinculados"><ul className="space-y-1.5 text-sm">{d.opportunities.map((o) => <li key={o.id}><Link href={`/negocios?abrir=${o.id}`} className="hover:underline">{o.name}</Link><span className="text-text-3">, {STAGES[o.stage as keyof typeof STAGES].toLowerCase()}</span></li>)}</ul></Section>}
          <Section title="Cambios">{d.activity.length ? <ul className="space-y-2 text-sm">{d.activity.map((a) => <li key={a.id}>{activityText(a)}<span className="block text-xs text-text-3">{actorName(a)}, {relativeTime(a.createdAt, now, user.timezone)}</span></li>)}</ul> : <p className="text-sm text-text-2">Sin cambios registrados.</p>}</Section>
        </Sheetlike>
      </div>
    </Page>
  );
}

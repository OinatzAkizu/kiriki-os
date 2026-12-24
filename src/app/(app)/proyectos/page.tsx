import Link from 'next/link';
import { NewButton } from '@/components/records/buttons';
import { DataTable, OpenFromUrl } from '@/components/records/table';
import { formValues } from '@/components/records/values';
import { Empty, Progress, Sheetlike } from '@/components/ui/display';
import { Page, viewOf, type Search } from '@/components/ui/page';
import { PRIORITIES, PROJECT_KINDS, PROJECT_STATUS, TASK_KINDS, TASK_STATUS } from '@/domain/entities';
import { plural } from '@/domain/format';
import { dayIn, relativeDay } from '@/domain/time';
import { requireUser } from '@/server/auth';
import { ctxOf } from '@/server/context';
import { loadProjects, prioritize } from '@/server/services/projects';

export const metadata = { title: 'Proyectos' };
const ORDER = ['active', 'idea', 'paused', 'done'] as const;

export default async function Projects({ searchParams }: { searchParams: Search }) {
  const user = await requireUser();
  const d = await loadProjects(ctxOf(user));
  const today = dayIn(new Date(), user.timezone);
  const open = d.tasks.filter((k) => k.status !== 'done');
  const TABS = [{ key: 'proyectos', label: 'Proyectos' }, { key: 'tareas', label: 'Tareas', count: open.length }];
  const view = await viewOf(searchParams, TABS);
  return (
    <Page title="Proyectos" tabs={TABS} view={view} base="/proyectos" actions={<><NewButton entity="tasks" variant={view === 'tareas' ? 'primary' : 'secondary'} />{view !== 'tareas' && <NewButton entity="projects" />}</>}>
      {view === 'proyectos' && (!d.projects.length ? <Sheetlike><Empty title="Sin proyectos" action={<NewButton entity="projects" />}>Una aplicación, un juego o una idea. Cada proyecto tiene su hoja de ruta, sus tareas y sus errores.</Empty></Sheetlike> : <>
        <OpenFromUrl entity="projects" rows={d.projects.map((p) => ({ id: p.id, record: formValues('projects', p, user.timezone) }))} />
        {ORDER.map((s) => { const list = d.projects.filter((p) => p.status === s); return list.length > 0 && (
          <section key={s}>
            <h2 className="mb-2 text-sm">{PROJECT_STATUS[s]} <span className="num text-text-3">{list.length}</span></h2>
            <Sheetlike><ul className="divide-y divide-line">{list.map((p) => (
              <li key={p.id} className="relative grid items-center gap-x-6 gap-y-2 px-4 py-3 hover:bg-raised/60 md:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_180px]">
                <div className="min-w-0"><h3 className="truncate text-base"><Link href={`/proyectos/${p.id}`} className="after:absolute after:inset-0">{p.name}</Link></h3><p className="truncate text-sm text-text-2">{p.description ?? PROJECT_KINDS[p.kind as keyof typeof PROJECT_KINDS]}</p></div>
                <div className="min-w-0 text-sm"><span className="block truncate">{p.next ? [p.next.version, p.next.title].filter(Boolean).join(', ') : 'Sin próxima versión'}</span><span className="text-xs text-text-2">{p.next?.dueDate && <span className={p.next.dueDate < today ? 'text-neg' : ''}>Entrega {relativeDay(p.next.dueDate, today)}</span>}{p.openBugs > 0 && <span className="text-neg">{p.next?.dueDate ? ', ' : ''}{plural(p.openBugs, 'error abierto', 'errores abiertos')}</span>}</span></div>
                <div>{p.total ? <><div className="mb-1 flex justify-between text-xs text-text-2"><span>Tareas</span><span className="num">{p.done} de {p.total}</span></div><Progress value={p.done / p.total} label={`Tareas hechas de ${p.name}`} /></> : <span className="text-xs text-text-3">Sin tareas</span>}</div>
              </li>
            ))}</ul></Sheetlike>
          </section>
        ); })}
      </>)}
      {view === 'tareas' && <Sheetlike><DataTable entity="tasks" label="Tareas" empty={<Empty title="Sin tareas" action={<NewButton entity="tasks" />}>Con fecha límite aparecen también en el calendario y en el centro de operaciones.</Empty>}
        filters={[{ key: 'status', label: 'Estado', options: Object.entries(TASK_STATUS).map(([value, label]) => ({ value, label })) }, { key: 'priority', label: 'Prioridad', options: Object.entries(PRIORITIES).map(([value, label]) => ({ value, label })) }, { key: 'project', label: 'Proyecto', options: d.projects.map((p) => ({ value: p.name, label: p.name })) }]}
        columns={[{ key: 'title', label: 'Tarea' }, { key: 'status', label: 'Estado' }, { key: 'due', label: 'Fecha límite', format: 'date' }, { key: 'priority', label: 'Prioridad', minor: true }, { key: 'project', label: 'Proyecto', minor: true }, { key: 'kind', label: 'Tipo', minor: true }]}
        rows={[...prioritize(open, today), ...d.tasks.filter((k) => k.status === 'done')].map((k) => ({ id: k.id, title: k.title, muted: k.status === 'done', record: formValues('tasks', k, user.timezone), actions: k.status === 'done' ? [{ label: 'Volver a pendiente', patch: { status: 'todo' }, done: 'Tarea pendiente de nuevo.' }] : [{ label: 'Marcar como hecha', patch: { status: 'done' }, done: 'Tarea hecha.' }],
          cells: { title: k.title, status: { v: k.status, text: TASK_STATUS[k.status as keyof typeof TASK_STATUS], status: true, tone: k.status === 'done' ? 'pos' : k.status === 'doing' ? 'info' : 'muted' }, due: { v: k.dueDate, text: k.dueDate ? relativeDay(k.dueDate, today) : '–', tone: k.dueDate && k.dueDate < today && k.status !== 'done' ? 'neg' : undefined }, priority: { v: k.priority, text: PRIORITIES[k.priority as keyof typeof PRIORITIES], tone: k.priority === 'high' ? 'warn' : undefined }, project: k.project, kind: { v: k.kind, text: TASK_KINDS[k.kind as keyof typeof TASK_KINDS], tone: k.kind === 'bug' ? 'neg' : undefined } } }))} /></Sheetlike>}
    </Page>
  );
}

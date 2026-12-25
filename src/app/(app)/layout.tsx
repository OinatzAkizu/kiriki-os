import { cookies } from 'next/headers';
import type { ReactNode } from 'react';
import { dayIn } from '@/domain/time';
import { RecordsProvider } from '@/components/records/provider';
import { Shell } from '@/components/shell/shell';
import { ToastProvider } from '@/components/ui/toast';
import { agentConfigs, toolsOf } from '@/server/agents/registry';
import { listProviders } from '@/server/ai';
import { requireUser } from '@/server/auth';
import { ctxOf } from '@/server/context';
import { loadDecisions } from '@/server/services/insights';
import { pulse } from '@/server/services/devices';
import { ACCEPTED } from '@/server/services/documents';
import { refOptions } from '@/server/services/records';

export default async function AppLayout({ children }: { children: ReactNode }) {
  const user = await requireUser();
  // La huella se toma antes que los datos: si algo cambia entre medias, se vuelve a pedir.
  const { build, mark } = await pulse(user);
  const [jar, refs, agents, providers, decisions] = await Promise.all([cookies(), refOptions(user.id), agentConfigs(user.id), listProviders(user.id), loadDecisions(ctxOf(user))]);
  return (
    <ToastProvider>
      <RecordsProvider data={{ today: dayIn(new Date(), user.timezone), currency: user.currency, tz: user.timezone, refs }}>
        <Shell theme={user.preferences.theme ?? 'dark'} collapsed={jar.get('kiriki_nav')?.value === '1'} panel={jar.get('kiriki_panel')?.value === '1'}
          data={{
            user: { name: user.name, email: user.email }, aiReady: providers.length > 0, pending: decisions.length, demo: user.demo, build, mark, accept: ACCEPTED,
            // Consultas que funcionan sin modelo: solo lectura y sin datos obligatorios.
            agents: agents.map((a) => ({ key: a.key, name: a.name, role: a.role, enabled: a.enabled, queries: toolsOf(a.key).filter((x) => x.risk === 'read' && x.schema.safeParse({}).success).map((x) => ({ tool: x.name, label: x.label })) })),
          }}>
          {children}
        </Shell>
      </RecordsProvider>
    </ToastProvider>
  );
}

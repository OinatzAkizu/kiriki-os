import { cookies } from 'next/headers';
import type { ReactNode } from 'react';
import { dayIn } from '@/domain/time';
import { RecordsProvider } from '@/components/records/provider';
import { Shell } from '@/components/shell/shell';
import { ToastProvider } from '@/components/ui/toast';
import { agentConfigs, toolsOf } from '@/server/agents/registry';
import { listProviders } from '@/server/ai';
import { requireUser } from '@/server/auth';
import { hasDemo } from '@/server/services/demo';
import { refOptions } from '@/server/services/records';
import { pendingApprovals } from '@/server/services/runs';

export default async function AppLayout({ children }: { children: ReactNode }) {
  const user = await requireUser();
  const [jar, refs, agents, providers, approvals, demo] = await Promise.all([cookies(), refOptions(user.id), agentConfigs(user.id), listProviders(user.id), pendingApprovals(user.id), hasDemo(user.id)]);
  return (
    <ToastProvider>
      <RecordsProvider data={{ today: dayIn(new Date(), user.timezone), currency: user.currency, tz: user.timezone, refs }}>
        <Shell theme={user.preferences.theme ?? 'dark'} collapsed={jar.get('kiriki_nav')?.value === '1'} panel={jar.get('kiriki_panel')?.value === '1'}
          data={{
            user: { name: user.name, email: user.email }, aiReady: providers.length > 0, approvals: approvals.length, demo,
            // Consultas que funcionan sin modelo: solo lectura y sin datos obligatorios.
            agents: agents.map((a) => ({ key: a.key, name: a.name, role: a.role, enabled: a.enabled, queries: toolsOf(a.key).filter((x) => x.risk === 'read' && x.schema.safeParse({}).success).map((x) => ({ tool: x.name, label: x.label })) })),
          }}>
          {children}
        </Shell>
      </RecordsProvider>
    </ToastProvider>
  );
}

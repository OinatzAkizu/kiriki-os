import { param, type Search } from '@/components/ui/page';
import { isAgentKey } from '@/domain/modules';
import { requireUser } from '@/server/auth';
import { listConversations } from '@/server/services/conversations';
import { AssistantView } from './view';

export const metadata = { title: 'Asistente' };

export default async function Assistant({ searchParams }: { searchParams: Search }) {
  const user = await requireUser();
  const [text, agent] = [await param(searchParams, 'texto'), await param(searchParams, 'agente')];
  return <AssistantView list={await listConversations(user.id)} agent={agent && isAgentKey(agent) ? agent : 'kiriki'} draft={text?.slice(0, 4000)} />;
}

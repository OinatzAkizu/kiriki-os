import { notFound } from 'next/navigation';
import { z } from 'zod';
import { isAgentKey } from '@/domain/modules';
import { requireUser } from '@/server/auth';
import { listConversations, loadConversation } from '@/server/services/conversations';
import { AssistantView } from '../view';

export const metadata = { title: 'Conversación' };

export default async function Conversation({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const c = z.uuid().safeParse(id).success ? await loadConversation(user.id, id).catch(() => null) : null;
  if (!c) notFound();
  return <AssistantView list={await listConversations(user.id)} id={c.id} agent={isAgentKey(c.agentKey) ? c.agentKey : 'kiriki'} messages={c.messages} more={c.more} />;
}

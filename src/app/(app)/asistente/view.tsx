import { Chat } from '@/components/chat/chat';
import { ConversationList } from '@/components/chat/conversations';
import type { AgentKey } from '@/domain/modules';
import type { MessageView, ConversationRow } from '@/server/services/conversations';

export function AssistantView({ list, id, agent, messages, more, draft }: { list: ConversationRow[]; id?: string; agent: AgentKey; messages?: MessageView[]; more?: boolean; draft?: string }) {
  return (
    <div className="flex h-full min-h-0 flex-col lg:flex-row">
      <h1 className="sr-only">Asistente</h1>
      <ConversationList items={list.map((c) => ({ id: c.id, title: c.title, agentKey: c.agentKey, at: c.updatedAt.toISOString() }))} />
      <div className="min-h-0 min-w-0 flex-1"><Chat key={id ?? `nueva${draft ?? ''}${agent}`} conversation={id} initial={messages} more={more} agent={agent} draft={draft} /></div>
    </div>
  );
}

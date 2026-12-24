import 'server-only';
import { asc, eq } from 'drizzle-orm';
import { round2, sum } from '@/domain/format';
import { db, t } from '../db';
import type { Ctx } from './activity';

export const OPEN_STAGES = ['idea', 'validating', 'proposal'] as const;

export async function loadBusiness(ctx: Pick<Ctx, 'userId'>) {
  const all = await db.select().from(t.opportunities).where(eq(t.opportunities.userId, ctx.userId)).orderBy(asc(t.opportunities.nextActionDate), asc(t.opportunities.name));
  const open = all.filter((o) => (OPEN_STAGES as readonly string[]).includes(o.stage));
  const won = all.filter((o) => o.stage === 'won');
  const closed = won.length + all.filter((o) => o.stage === 'lost').length;
  return {
    all, open, won,
    potential: sum(open.map((o) => o.value ?? 0)),
    /** Solo cuenta lo que tiene probabilidad asignada: no se supone ninguna. */
    weighted: sum(open.map((o) => (o.value && o.probability !== null ? round2((o.value * o.probability) / 100) : 0))),
    withoutOdds: open.filter((o) => o.value && o.probability === null).length,
    collected: sum(won.filter((o) => o.paidAt).map((o) => o.value ?? 0)),
    toCollect: sum(won.filter((o) => !o.paidAt).map((o) => o.value ?? 0)),
    winRate: closed ? won.length / closed : null,
  };
}
export type OpportunityRow = Awaited<ReturnType<typeof loadBusiness>>['all'][number];

import 'server-only';
import { desc, eq } from 'drizzle-orm';
import { round2, sum } from '@/domain/format';
import { dayIn, monthOf } from '@/domain/time';
import { db, t } from '../db';
import type { Ctx } from './activity';

export const matchName = (m: { homeTeam: string; awayTeam: string }) => `${m.homeTeam} – ${m.awayTeam}`;
export const matchIncome = (m: { fee: number; travelAmount: number }) => round2(m.fee + m.travelAmount);

export async function loadRefereeing(ctx: Ctx) {
  const matches = await db.select().from(t.matches).where(eq(t.matches.userId, ctx.userId)).orderBy(desc(t.matches.startsAt));
  const now = Date.now();
  const done = matches.filter((m) => m.status === 'done');
  const upcoming = matches.filter((m) => m.status === 'scheduled' && m.startsAt.getTime() >= now).reverse();
  const unpaid = done.filter((m) => !m.paidAt && matchIncome(m) > 0);
  const avg = (xs: (number | null)[]) => { const v = xs.filter((x): x is number => x !== null); return v.length ? round2(sum(v) / v.length) : null; };
  const group = (keyOf: (m: (typeof matches)[number]) => string) => {
    const g = new Map<string, typeof matches>();
    for (const m of done) g.set(keyOf(m), [...(g.get(keyOf(m)) ?? []), m]);
    return [...g].map(([key, ms]) => ({ key, count: ms.length, income: sum(ms.map(matchIncome)), travel: sum(ms.map((m) => m.travelAmount)), self: avg(ms.map((m) => m.selfRating)), assessor: avg(ms.map((m) => m.assessorRating)) }));
  };
  return {
    matches, done, upcoming, unpaid,
    income: sum(done.map(matchIncome)), collected: sum(done.filter((m) => m.paidAt).map(matchIncome)), pending: sum(unpaid.map(matchIncome)),
    km: sum(done.map((m) => m.travelKm ?? 0)), self: avg(done.map((m) => m.selfRating)), assessor: avg(done.map((m) => m.assessorRating)),
    byCompetition: group((m) => m.competition).sort((a, b) => b.count - a.count),
    byMonth: group((m) => monthOf(dayIn(m.startsAt, ctx.tz))).sort((a, b) => a.key.localeCompare(b.key)),
  };
}
export type Refereeing = Awaited<ReturnType<typeof loadRefereeing>>;
export type MatchRow = Refereeing['matches'][number];

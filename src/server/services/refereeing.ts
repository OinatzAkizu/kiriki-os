import 'server-only';
import { desc, eq } from 'drizzle-orm';
import { round2, sum } from '@/domain/format';
import { dayIn, monthOf } from '@/domain/time';
import { db, t } from '../db';
import type { Ctx } from './activity';

export const matchName = (m: { homeTeam: string; awayTeam: string }) => `${m.homeTeam} – ${m.awayTeam}`;
export const matchIncome = (m: { fee: number; travelAmount: number }) => round2(m.fee + m.travelAmount);

type Match = typeof t.matches.$inferSelect;
const avg = (xs: (number | null)[]) => { const v = xs.filter((x): x is number => x !== null); return v.length ? round2(sum(v) / v.length) : null; };

/** Totales de un conjunto de partidos arbitrados. */
export function summarize(done: readonly Match[], tz: string) {
  const group = (keyOf: (m: Match) => string) => {
    const g = new Map<string, Match[]>();
    for (const m of done) g.set(keyOf(m), [...(g.get(keyOf(m)) ?? []), m]);
    return [...g].map(([key, ms]) => ({ key, count: ms.length, income: sum(ms.map(matchIncome)), travel: sum(ms.map((m) => m.travelAmount)), self: avg(ms.map((m) => m.selfRating)), assessor: avg(ms.map((m) => m.assessorRating)) }));
  };
  return {
    count: done.length, income: sum(done.map(matchIncome)), collected: sum(done.filter((m) => m.paidAt).map(matchIncome)),
    km: sum(done.map((m) => m.travelKm ?? 0)), self: avg(done.map((m) => m.selfRating)), assessor: avg(done.map((m) => m.assessorRating)),
    byCompetition: group((m) => m.competition).sort((a, b) => b.count - a.count),
    byMonth: group((m) => monthOf(dayIn(m.startsAt, tz))).sort((a, b) => a.key.localeCompare(b.key)),
  };
}

export async function loadRefereeing(ctx: Ctx) {
  const matches = await db.select().from(t.matches).where(eq(t.matches.userId, ctx.userId)).orderBy(desc(t.matches.startsAt));
  const now = Date.now();
  const done = matches.filter((m) => m.status === 'done');
  const upcoming = matches.filter((m) => m.status === 'scheduled' && m.startsAt.getTime() >= now).reverse();
  const unpaid = done.filter((m) => !m.paidAt && matchIncome(m) > 0);
  const { count: _c, ...totals } = summarize(done, ctx.tz);
  return { matches, done, upcoming, unpaid, pending: sum(unpaid.map(matchIncome)), ...totals };
}
export type Refereeing = Awaited<ReturnType<typeof loadRefereeing>>;
export type MatchRow = Refereeing['matches'][number];

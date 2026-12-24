import { and, desc, eq, inArray } from 'drizzle-orm';
import { MODULES, type ModuleKey } from '@/domain/modules';
import { ENTITIES, type EntityKey } from '@/domain/entities';
import { relativeTime } from '@/domain/time';
import { ctxOf } from '@/server/context';
import { db, t } from '@/server/db';
import { authed, json } from '@/server/http';
import { activityText } from '@/server/services/activity-text';
import { loadInsights } from '@/server/services/insights';

/** Avisos y últimos cambios del módulo que se está viendo. */
export const GET = authed(async (user, req) => {
  const k = new URL(req.url).searchParams.get('module') ?? 'home';
  const current = (k in MODULES ? k : 'home') as ModuleKey;
  const entities = (Object.keys(ENTITIES) as EntityKey[]).filter((e) => ENTITIES[e].href.split('?')[0] === MODULES[current].href) as string[];
  const [insights, rows] = await Promise.all([
    loadInsights(ctxOf(user)),
    db.select().from(t.activity).where(and(eq(t.activity.userId, user.id), entities.length ? inArray(t.activity.entity, entities) : undefined)).orderBy(desc(t.activity.createdAt)).limit(8),
  ]);
  const now = new Date();
  return json({
    module: current, insights: insights.filter((i) => current === 'home' || i.module === current).slice(0, 8),
    activity: rows.map((a) => ({ id: a.id, text: activityText(a), when: relativeTime(a.createdAt, now, user.timezone) })),
  });
});

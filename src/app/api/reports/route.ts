import { z } from 'zod';
import { REPORT_TYPES, type ReportType } from '@/domain/schedule';
import { ctxOf } from '@/server/context';
import { authed, json } from '@/server/http';
import { createReport } from '@/server/services/reports';

const schema = z.strictObject({ type: z.enum(Object.keys(REPORT_TYPES) as [ReportType, ...ReportType[]]) });
export const POST = authed(async (user, req) => json({ id: await createReport(ctxOf(user), schema.parse(await req.json()).type) }, 201));

import type { Receivable, RecurringLike, TransactionLike } from '@/domain/finance';
import type { TradeLike } from '@/domain/trading';

let n = 0;
const id = () => `id-${(n += 1)}`;
export const tx = (p: Partial<TransactionLike>): TransactionLike => ({ id: id(), accountId: 'a', toAccountId: null, date: '2026-03-10', kind: 'expense', amount: 10, category: 'Otros', description: null, sourceModule: 'manual', status: 'posted', recurringId: null, extraordinary: false, ...p });
export const recurring = (p: Partial<RecurringLike>): RecurringLike => ({ id: id(), name: 'Fijo', kind: 'expense', amount: 100, category: 'Vivienda', active: true, dayOfMonth: 1, startDate: '2025-01-01', endDate: null, ...p });
export const receivable = (p: Partial<Receivable>): Receivable => ({ id: id(), amount: 60, label: 'Partido', module: 'refereeing', date: '2026-04-10', state: 'due', ...p });
export const trade = (p: Partial<TradeLike>): TradeLike => ({ id: id(), symbol: 'NAS100', direction: 'long', openedAt: new Date('2026-03-02T10:00Z'), closedAt: new Date('2026-03-02T11:00Z'), riskAmount: 50, pnl: 100, fees: 0, setup: null, followedPlan: true, mistakes: [], capitalAtOpen: null, riskLimitAtOpen: null, ...p });

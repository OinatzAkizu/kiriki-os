import { Skeleton } from '@/components/ui/display';

export default function Loading() {
  return (
    <div role="status" aria-label="Cargando" className="mx-auto max-w-[1360px] space-y-4 p-4 md:p-6">
      <Skeleton className="h-7 w-48" /><Skeleton className="h-20 !rounded-lg" /><div className="grid gap-4 lg:grid-cols-3"><Skeleton className="h-72 !rounded-lg lg:col-span-2" /><Skeleton className="h-72 !rounded-lg" /></div>
    </div>
  );
}

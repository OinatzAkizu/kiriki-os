export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs' || process.env.KIRIKI_INLINE_WORKER === 'false') return;
  const store = globalThis as { __kirikiJobs?: boolean };
  if (store.__kirikiJobs) return;
  store.__kirikiJobs = true;
  const { startJobs } = await import('./server/jobs');
  startJobs();
}

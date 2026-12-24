import { closeDb } from './server/db';
import { startJobs } from './server/jobs';

const stop = startJobs();
console.log('KIRIKI OS: tareas en segundo plano en marcha.');
for (const s of ['SIGINT', 'SIGTERM'] as const) {
  process.once(s, () => { void stop().then(closeDb).then(() => process.exit(0)); });
}

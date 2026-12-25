import 'server-only';
import { recoverRuns } from './agents/runtime';
import { recoverAutomations, runDue } from './services/automations';

const EVERY = 15_000;

/** Bucle de segundo plano. Puede haber varios a la vez: la base de datos reparte el trabajo. */
export function startJobs(): () => Promise<void> {
  let stopped = false;
  let current: Promise<void> = Promise.resolve();
  const tick = async () => {
    try {
      await recoverRuns();
      await recoverAutomations();
      await runDue();
    } catch (e) {
      console.error('[tareas]', e instanceof Error ? e.message : e);
    }
  };
  const loop = () => { if (!stopped) current = tick().then(() => { if (!stopped) timer = setTimeout(loop, EVERY); }); };
  let timer = setTimeout(loop, 1000);
  return async () => { stopped = true; clearTimeout(timer); await current; };
}

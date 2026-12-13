import { after } from 'next/server.js';
import { runEvaluationJob } from './evaluation.ts';

/** The database creates a durable evaluation job when it ends the practice. Opted-in clients
 * can see the saved transcript immediately; the maintenance worker is the fallback. Register
 * in the request handler before the response starts streaming. */
export function scheduleRequestedEvaluation(req: Request): ((sessionId: string) => void) | undefined {
  if (!req.headers.get('prefer')?.split(',').some((value) => value.trim().toLowerCase() === 'respond-async')) return undefined;
  let readyId: string | undefined;
  after(async () => {
    if (readyId) await runEvaluationJob(readyId).catch(() => undefined);
  });
  return (sessionId) => { readyId = sessionId; };
}

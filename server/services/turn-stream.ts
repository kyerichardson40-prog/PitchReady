import { ApiError } from '../http.ts';
import type { TurnEvents, TurnResponse } from './practice.ts';

/**
 * With `Accept: application/x-ndjson`, sends one JSON line per event as it happens:
 * {type:'rep'|'partial'|'audio'|'done'|'error', …}. Otherwise the whole result at the end, as before.
 * All checks (sign-in, origin, input) have already passed before the stream starts.
 */
export function respond(req: Request, run: (events?: TurnEvents) => Promise<TurnResponse>): Promise<TurnResponse> | Response {
  if (!(req.headers.get('accept') ?? '').includes('application/x-ndjson')) return run();
  const enc = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async start(ctl) {
      const send = (o: unknown) => { try { ctl.enqueue(enc.encode(JSON.stringify(o) + '\n')); } catch { /* client went away */ } };
      let lastPartial = 0;
      try {
        const r = await run({
          rep: (session) => send({ type: 'rep', session }),
          // Partial text at most ~10 times a second.
          partial: (text) => { const now = Date.now(); if (now - lastPartial > 90) { lastPartial = now; send({ type: 'partial', text }); } },
          audio: (index, audio) => send({ type: 'audio', index, ...audio }),
        });
        send({ type: 'done', ...r });
      } catch (e) {
        const err = e instanceof ApiError ? e : null;
        if (!err) console.error('[turn] stream failed', (e as Error)?.name);
        send({ type: 'error', status: err?.status ?? 500, code: err?.code ?? 'internal_error', message: err?.message ?? 'Something went wrong. Please try again.' });
      } finally {
        try { ctl.close(); } catch { /* already closed */ }
      }
    },
  });
  return new Response(body, { status: 200, headers: { 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-store', 'x-accel-buffering': 'no' } });
}

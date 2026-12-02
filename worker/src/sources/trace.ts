// Lets a search report each outgoing request as it happens, so the dashboard
// can show what was asked of each source and what came back.
import { AsyncLocalStorage } from 'node:async_hooks';

export type SearchEvent =
  | { t: 'start'; params: Record<string, unknown>; sources: string[] }
  | { t: 'req'; id: number; source: string; method: string; url: string; body?: string }
  | { t: 'res'; id: number; source: string; status?: number; ms: number; bytes?: number; error?: string }
  | {
      t: 'source';
      source: string;
      ok: boolean;
      count: number;
      ms: number;
      error?: string;
      sample: Array<{ title: string; company?: string; location?: string }>;
    }
  | { t: 'saving'; count: number }
  | { t: 'done'; processed: number; counts: Record<string, number>; errors: Record<string, string> }
  | { t: 'error'; message: string }
  | { t: 'ping' };

interface TraceContext {
  source: string;
  emit: (e: SearchEvent) => void;
  /** Key and token values to blank out of anything shown. */
  secrets: string[];
}

const store = new AsyncLocalStorage<TraceContext>();
let nextId = 1;

export function withTrace<T>(ctx: TraceContext, fn: () => Promise<T>): Promise<T> {
  return store.run(ctx, fn);
}

function redact(text: string, secrets: string[]): string {
  let out = text;
  for (const s of secrets) if (s && s.length >= 6) out = out.split(s).join('•••');
  return out.replace(/([?&](?:app_id|app_key|api_key|apikey|key|token)=)[^&]*/gi, '$1•••');
}

/** fetch() for sources: same behavior, plus a report of the request and response when a search is being traced. */
export async function sourceFetch(input: string, init?: RequestInit): Promise<Response> {
  const ctx = store.getStore();
  if (!ctx) return fetch(input, init);

  const id = nextId++;
  const body = typeof init?.body === 'string' ? redact(init.body, ctx.secrets).slice(0, 2000) : undefined;
  ctx.emit({ t: 'req', id, source: ctx.source, method: init?.method ?? 'GET', url: redact(input, ctx.secrets), body });
  const started = Date.now();
  try {
    const res = await fetch(input, init);
    const len = res.headers.get('content-length');
    ctx.emit({ t: 'res', id, source: ctx.source, status: res.status, ms: Date.now() - started, bytes: len ? Number(len) : undefined });
    return res;
  } catch (err) {
    ctx.emit({ t: 'res', id, source: ctx.source, ms: Date.now() - started, error: err instanceof Error ? err.message : String(err) });
    throw err;
  }
}

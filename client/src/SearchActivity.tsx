import { useEffect, useRef, useState } from 'react';

// What the server streams back while a search runs (see worker/src/sources/trace.ts).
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

interface RequestLog {
  id: number;
  method: string;
  url: string;
  body?: string;
  status?: number;
  ms?: number;
  bytes?: number;
  error?: string;
}

interface SourceLog {
  name: string;
  state: 'running' | 'ok' | 'failed';
  requests: RequestLog[];
  count?: number;
  ms?: number;
  error?: string;
  sample: Array<{ title: string; company?: string; location?: string }>;
}

export interface Activity {
  startedAt: number;
  params: Record<string, unknown>;
  sources: SourceLog[];
  phase: 'searching' | 'saving' | 'done' | 'failed';
  message?: string;
}

/** Folds one streamed event into the activity log. */
export function applyEvent(a: Activity, e: SearchEvent): Activity {
  const withSource = (name: string, fn: (s: SourceLog) => SourceLog): Activity => ({
    ...a,
    sources: a.sources.map((s) => (s.name === name ? fn(s) : s)),
  });
  switch (e.t) {
    case 'start':
      return { ...a, params: e.params, sources: e.sources.map((name) => ({ name, state: 'running', requests: [], sample: [] })) };
    case 'req':
      return withSource(e.source, (s) => ({ ...s, requests: [...s.requests, { id: e.id, method: e.method, url: e.url, body: e.body }] }));
    case 'res':
      return withSource(e.source, (s) => ({
        ...s,
        requests: s.requests.map((r) => (r.id === e.id ? { ...r, status: e.status, ms: e.ms, bytes: e.bytes, error: e.error } : r)),
      }));
    case 'source':
      return withSource(e.source, (s) => ({ ...s, state: e.ok ? 'ok' : 'failed', count: e.count, ms: e.ms, error: e.error, sample: e.sample }));
    case 'saving':
      return { ...a, phase: 'saving', message: `Saving and scoring ${e.count} results…` };
    case 'done':
      return { ...a, phase: a.phase === 'failed' ? 'failed' : 'done', message: a.phase === 'failed' ? a.message : `Done, ${e.processed} results.` };
    case 'error':
      return { ...a, phase: 'failed', message: e.message };
    default:
      return a;
  }
}

export function newActivity(params: Record<string, unknown>): Activity {
  return { startedAt: Date.now(), params, sources: [], phase: 'searching', message: 'Starting…' };
}

const secs = (ms?: number) => (ms === undefined ? '' : ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`);
const size = (b?: number) => (b === undefined ? '' : b < 1024 ? `${b} B` : b < 1048576 ? `${(b / 1024).toFixed(0)} KB` : `${(b / 1048576).toFixed(1)} MB`);

function Elapsed({ from, running }: { from: number; running: boolean }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [running]);
  return <>{Math.max(0, Math.round((now - from) / 1000))} s</>;
}

export function Spinner() {
  return <span className="spinner" aria-hidden="true" />;
}

function SourceRow({ s }: { s: SourceLog }) {
  const [open, setOpen] = useState(false);
  return (
    <li className={`act-source ${s.state}`}>
      <button type="button" className="act-head" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <span className="act-state">{s.state === 'running' ? <Spinner /> : s.state === 'ok' ? '✓' : '✕'}</span>
        <span className="act-name">{s.name}</span>
        <span className="muted small">
          {s.state === 'running'
            ? s.requests.length
              ? `${s.requests.filter((r) => r.ms !== undefined).length}/${s.requests.length} requests back`
              : 'waiting'
            : s.state === 'ok'
              ? `${s.count} results · ${secs(s.ms)}`
              : `failed · ${secs(s.ms)}`}
        </span>
        <span className="act-caret">{open ? '▾' : '▸'}</span>
      </button>
      {s.error && <p className="error small act-error">{s.error}</p>}
      {open && (
        <div className="act-body">
          {s.requests.length === 0 && <p className="muted small">No requests yet.</p>}
          {s.requests.map((r) => (
            <div key={r.id} className="act-req">
              <div className="act-req-line">
                <code className="act-method">{r.method}</code>
                <code className="act-url">{r.url}</code>
              </div>
              {r.body && (
                <details>
                  <summary className="muted small">Request body</summary>
                  <pre>{pretty(r.body)}</pre>
                </details>
              )}
              <div className="muted small">
                {r.ms === undefined ? (
                  <>
                    <Spinner /> waiting for a response
                  </>
                ) : r.error ? (
                  <span className="error">{r.error}</span>
                ) : (
                  <>
                    <span className={r.status && r.status < 400 ? 'ok-text' : 'error'}>HTTP {r.status}</span> · {secs(r.ms)}
                    {r.bytes !== undefined && <> · {size(r.bytes)}</>}
                  </>
                )}
              </div>
            </div>
          ))}
          {s.sample.length > 0 && (
            <>
              <p className="muted small act-sample-head">
                First {s.sample.length} of {s.count} returned
              </p>
              <ul className="act-sample">
                {s.sample.map((x, i) => (
                  <li key={i}>
                    {x.title}
                    {(x.company || x.location) && <span className="muted"> · {[x.company, x.location].filter(Boolean).join(' · ')}</span>}
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </li>
  );
}

function pretty(body: string): string {
  try {
    return JSON.stringify(JSON.parse(body), null, 2);
  } catch {
    return body;
  }
}

/** Popover listing what each source was asked and what it returned, live while the search runs. */
export function ActivityPopover({ activity, onClose }: { activity: Activity; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    const click = (e: MouseEvent) => {
      const el = e.target as HTMLElement;
      if (ref.current && !ref.current.contains(el) && !el.closest('.act-toggle')) onClose();
    };
    document.addEventListener('keydown', key);
    document.addEventListener('mousedown', click);
    return () => {
      document.removeEventListener('keydown', key);
      document.removeEventListener('mousedown', click);
    };
  }, [onClose]);

  const running = activity.phase === 'searching' || activity.phase === 'saving';
  const params = Object.entries(activity.params).filter(([, v]) => v !== undefined && v !== '' && v !== false);
  const done = activity.sources.filter((s) => s.state !== 'running').length;

  return (
    <div className="act-pop" ref={ref} role="dialog" aria-label="Search activity">
      <div className="act-top">
        <strong>Search activity</strong>
        <span className="muted small">
          {running && <Spinner />} {activity.sources.length ? `${done}/${activity.sources.length} sources` : ''} ·{' '}
          <Elapsed from={activity.startedAt} running={running} />
        </span>
        <button type="button" className="mini" onClick={onClose} aria-label="Close">
          ✕
        </button>
      </div>
      <div className="act-params">
        {params.map(([k, v]) => (
          <span key={k} className="chip">
            {k}: {String(v)}
          </span>
        ))}
      </div>
      {activity.message && <p className={`small ${activity.phase === 'failed' ? 'error' : 'muted'}`}>{activity.message}</p>}
      <ul className="act-list">
        {activity.sources.map((s) => (
          <SourceRow key={s.name} s={s} />
        ))}
      </ul>
      <p className="muted small">Keys and tokens are hidden. Click a source to see its requests and results.</p>
    </div>
  );
}

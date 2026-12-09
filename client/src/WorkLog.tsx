import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from './api';
import { Spinner } from './SearchActivity';
import ActivityForm, { PRESETS, blankActivity } from './worklog/ActivityForm';
import { companyKey, findCompany } from './worklog/company';
import { filesFromDrop } from './worklog/eml';
import { activitiesInWeek, downloadBackup, downloadWeekPdf, downloadWorkbook } from './worklog/exporters';
import { importFiles, type ImportOutcome, type Progress } from './worklog/importer';
import type { Activity, Company, LogData, LogSettings } from './worklog/types';
import { METHOD_LABELS } from './worklog/types';
import { shortDate, todayInTexas, weekLabel, weekStart, weeksBetween } from './worklog/weeks';

const TABS = [
  ['weeks', 'Weeks'],
  ['review', 'Review'],
  ['import', 'Import email'],
  ['add', 'Add activity'],
  ['companies', 'Companies'],
  ['export', 'Export & settings'],
] as const;
type Tab = (typeof TABS)[number][0];

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export default function WorkLog() {
  const [data, setData] = useState<LogData | null>(null);
  const [tab, setTab] = useState<Tab>('weeks');
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await api<LogData>('/api/log'));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load');
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  // Saves rows (and any address book change) and merges them into what's shown.
  const saveActivities = useCallback(async (rows: Activity[]) => {
    for (let i = 0; i < rows.length; i += 500) {
      await api('/api/log/activities', { body: { activities: rows.slice(i, i + 500) } });
    }
    setData((d) => {
      if (!d) return d;
      const byId = new Map(d.activities.map((a) => [a.id, a]));
      for (const r of rows) byId.set(r.id, r);
      return { ...d, activities: [...byId.values()].sort((a, b) => b.date.localeCompare(a.date)) };
    });
  }, []);

  const saveCompany = useCallback(
    async (c: Company) => {
      await api('/api/log/companies', { method: 'PUT', body: { companies: [c] } });
      // Fill the address into every row for this employer that doesn't have one yet.
      const missing = (data?.activities ?? []).filter(
        (a) => companyKey(a.employer) === companyKey(c.name) && ((!a.employerAddress && c.address) || (!a.employerWebsite && c.website))
      );
      if (missing.length) {
        await saveActivities(missing.map((a) => ({ ...a, employerAddress: a.employerAddress || c.address, employerWebsite: a.employerWebsite || c.website })));
      }
      setData((d) => d && { ...d, companies: [...d.companies.filter((x) => companyKey(x.name) !== companyKey(c.name)), c].sort((a, b) => a.name.localeCompare(b.name)) });
    },
    [data, saveActivities]
  );

  const removeActivity = async (id: string) => {
    if (!confirm('Delete this activity from the log?')) return;
    await api(`/api/log/activities/${encodeURIComponent(id)}`, { method: 'DELETE' });
    setData((d) => d && { ...d, activities: d.activities.filter((a) => a.id !== id) });
  };

  const saveSettings = async (s: LogSettings) => {
    const saved = await api<LogSettings>('/api/log/settings', { method: 'PUT', body: s });
    setData((d) => d && { ...d, settings: saved });
  };

  const review = data?.activities.filter((a) => a.status === 'needs-review') ?? [];

  return (
    <div>
      <header>
        <div>
          <h1>TWC work search log</h1>
          <p className="muted small">Emails are read in this browser only. Just the log rows are saved to your account.</p>
        </div>
      </header>
      <div className="tabs">
        {TABS.map(([key, label]) => (
          <button key={key} className={tab === key ? 'active' : ''} onClick={() => setTab(key)}>
            {label}
            {key === 'review' && review.length > 0 && <span className="count-badge">{review.length}</span>}
          </button>
        ))}
      </div>
      {error && <p className="error">{error}</p>}
      {!data && !error && <p>Loading…</p>}
      {data && !data.settings.claimStartDate && tab !== 'export' && (
        <p className="banner">
          Set your claim start date first, so imports skip older mail and weeks are counted from it.{' '}
          <button className="mini" onClick={() => setTab('export')}>
            Open settings
          </button>
        </p>
      )}
      {data && tab === 'weeks' && <Weeks data={data} onSave={saveActivities} onDelete={removeActivity} onSaveCompany={saveCompany} />}
      {data && tab === 'review' && <Review data={data} rows={review} onSave={saveActivities} onSaveCompany={saveCompany} />}
      {data && tab === 'import' && <ImportPanel data={data} onSave={saveActivities} onSaveSettings={saveSettings} onReview={() => setTab('review')} />}
      {data && tab === 'add' && <AddPanel data={data} onSave={saveActivities} onSaveCompany={saveCompany} />}
      {data && tab === 'companies' && <Companies data={data} onSave={saveCompany} onReload={load} />}
      {data && tab === 'export' && <ExportPanel data={data} onSaveSettings={saveSettings} onRestored={load} />}
    </div>
  );
}

type SaveRows = (rows: Activity[]) => Promise<void>;
type SaveCompany = (c: Company) => Promise<void>;

function ActivityRow({
  a,
  companies,
  onSave,
  onDelete,
  onSaveCompany,
}: {
  a: Activity;
  companies: Company[];
  onSave: SaveRows;
  onDelete?: (id: string) => void;
  onSaveCompany: SaveCompany;
}) {
  const [editing, setEditing] = useState(false);
  if (editing) {
    return (
      <li className="log-row editing">
        <ActivityForm
          initial={a}
          companies={companies}
          submitLabel="Save"
          onCancel={() => setEditing(false)}
          onSubmit={async (next, book) => {
            if (book) await onSaveCompany(book);
            await onSave([next]);
            setEditing(false);
          }}
        />
      </li>
    );
  }
  return (
    <li className={`log-row ${a.status}`}>
      <div className="log-row-main">
        <span className="log-date">{shortDate(a.date)}</span>
        <span className="log-what">
          <strong>{a.employer || <em className="muted">No employer</em>}</strong>
          {a.jobTitle && <> · {a.jobTitle}</>}
          <span className="muted small">
            {' '}
            · {METHOD_LABELS[a.method]} · {a.result}
            {a.contactPerson && <> · {a.contactPerson}</>}
          </span>
          {!a.employerAddress && a.employer && <span className="chip warn">No address</span>}
          {a.status === 'needs-review' && <span className="chip">Needs review</span>}
          {a.status === 'rejected' && <span className="chip">Not counted</span>}
        </span>
        <span className="log-actions">
          {/interview/i.test(a.result) && (
            <a className="mini-link" href={prepLink(a)} title="Practice interview questions for this job">
              Prep
            </a>
          )}
          <button className="mini" onClick={() => setEditing(true)}>
            Edit
          </button>
          {onDelete && (
            <button className="mini" onClick={() => onDelete(a.id)}>
              Delete
            </button>
          )}
        </span>
      </div>
      {a.employerAddress && <div className="muted small log-address">{a.employerAddress}</div>}
    </li>
  );
}

/** Interview prep for an activity: from its listing when it has one, else (or if it's gone) from the title and employer. */
function prepLink(a: Activity): string {
  const q: Record<string, string> = { title: a.jobTitle || 'Interview', company: a.employer };
  if (a.listingId) q.listing = a.listingId;
  return `#/practice/interview?${new URLSearchParams(q)}`;
}

function Weeks({ data, onSave, onDelete, onSaveCompany }: { data: LogData; onSave: SaveRows; onDelete: (id: string) => void; onSaveCompany: SaveCompany }) {
  const { settings, activities } = data;
  const [open, setOpen] = useState<string | null>(() => weekStart(todayInTexas(), settings.weekStartsOn));
  const [busy, setBusy] = useState<string | null>(null);

  const weeks = useMemo(() => {
    const earliest = activities.reduce((m, a) => (a.date < m ? a.date : m), todayInTexas());
    const from = settings.claimStartDate ?? earliest;
    return weeksBetween(from, todayInTexas(), settings.weekStartsOn).reverse();
  }, [activities, settings]);

  const pdf = async (w: string) => {
    setBusy(w);
    try {
      await downloadWeekPdf(data, [w]);
    } finally {
      setBusy(null);
    }
  };

  if (!weeks.length) return <p className="muted">No weeks yet.</p>;
  const current = weekStart(todayInTexas(), settings.weekStartsOn);

  return (
    <ul className="list">
      {weeks.map((w) => {
        const rows = activities.filter((a) => weekStart(a.date, settings.weekStartsOn) === w).sort((a, b) => a.date.localeCompare(b.date));
        const counted = rows.filter((a) => a.status === 'confirmed').length;
        const pending = rows.filter((a) => a.status === 'needs-review').length;
        const short = counted < settings.requiredPerWeek;
        const isOpen = open === w;
        return (
          <li key={w} className={`card week ${short ? (w === current ? 'in-progress' : 'short') : 'met'}`}>
            <button className="week-head" onClick={() => setOpen(isOpen ? null : w)} aria-expanded={isOpen}>
              <span className="week-label">
                {weekLabel(w)}
                {w === current && <span className="chip">This week</span>}
              </span>
              <span className="week-count">
                <strong>{counted}</strong> / {settings.requiredPerWeek}
                {pending > 0 && <span className="muted small"> (+{pending} to review)</span>}
              </span>
              <span className="week-flag">{short ? (w === current ? '…' : '⚠ Short') : '✓'}</span>
            </button>
            {isOpen && (
              <div className="week-body">
                <ul className="log-rows">
                  {rows.map((a) => (
                    <ActivityRow key={a.id} a={a} companies={data.companies} onSave={onSave} onDelete={onDelete} onSaveCompany={onSaveCompany} />
                  ))}
                  {rows.length === 0 && <p className="muted small">Nothing logged this week.</p>}
                </ul>
                <div className="actions">
                  <button onClick={() => pdf(w)} disabled={busy === w}>
                    {busy === w ? 'Making PDF…' : 'PDF for this week'}
                  </button>
                  {pending > 0 && <span className="muted small">Rows waiting for review aren't counted or exported.</span>}
                </div>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function Review({ data, rows, onSave, onSaveCompany }: { data: LogData; rows: Activity[]; onSave: SaveRows; onSaveCompany: SaveCompany }) {
  const [editing, setEditing] = useState<string | null>(null);
  const sorted = [...rows].sort((a, b) => a.date.localeCompare(b.date));
  if (!sorted.length) return <p className="muted">Nothing to review. Imported rows that were unclear, and sent mail, show up here.</p>;

  const setStatus = (a: Activity, status: Activity['status']) => onSave([{ ...a, status }]);
  const confirmAll = () => {
    const ready = sorted.filter((a) => a.employer && a.jobTitle);
    if (ready.length && confirm(`Confirm ${ready.length} rows that have an employer and a title?`)) onSave(ready.map((a) => ({ ...a, status: 'confirmed' })));
  };

  return (
    <>
      <div className="section-head">
        <p className="muted small">
          Confirm what counts as a work search activity, fix anything wrong, and reject the rest. Only confirmed rows count toward a week.
        </p>
        <button className="mini" onClick={confirmAll}>
          Confirm all complete rows
        </button>
      </div>
      <ul className="list">
        {sorted.map((a) => (
          <li key={a.id} className="card review">
            {editing === a.id ? (
              <ActivityForm
                initial={{ ...a, status: 'confirmed' }}
                companies={data.companies}
                submitLabel="Save and confirm"
                onCancel={() => setEditing(null)}
                onSubmit={async (next, book) => {
                  if (book) await onSaveCompany(book);
                  await onSave([next]);
                  setEditing(null);
                }}
              />
            ) : (
              <>
                <div className="card-main">
                  <span>
                    <strong>{a.employer || <em className="muted">Employer unknown</em>}</strong> ·{' '}
                    {a.jobTitle || <em className="muted">title unknown</em>}
                  </span>
                  <span className="muted small">{shortDate(a.date)}</span>
                </div>
                <div className="muted small">
                  {METHOD_LABELS[a.method]} · {a.result}
                  {a.contactPerson && <> · {a.contactPerson}</>}
                  {a.confidence != null && <> · {Math.round(a.confidence * 100)}% sure</>}
                </div>
                {a.evidence && <div className="evidence small">{a.evidence}</div>}
                <div className="actions">
                  <button className="active" onClick={() => setStatus(a, 'confirmed')} disabled={!a.employer}>
                    Confirm
                  </button>
                  <button onClick={() => setEditing(a.id)}>Edit</button>
                  <button onClick={() => setStatus(a, 'rejected')}>Not a work search</button>
                </div>
              </>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}

function ImportPanel({
  data,
  onSave,
  onSaveSettings,
  onReview,
}: {
  data: LogData;
  onSave: SaveRows;
  onSaveSettings: (s: LogSettings) => Promise<void>;
  onReview: () => void;
}) {
  const [progress, setProgress] = useState<Progress | null>(null);
  const [outcome, setOutcome] = useState<ImportOutcome | null>(null);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    // React doesn't know the folder-picker attributes.
    input.current?.setAttribute('webkitdirectory', '');
    input.current?.setAttribute('directory', '');
  }, []);

  const run = async (files: File[]) => {
    setError(null);
    setOutcome(null);
    setSaved(false);
    if (!files.some((f) => f.name.toLowerCase().endsWith('.eml'))) {
      setError('No .eml files in that folder. Pick the folder the export tool wrote.');
      return;
    }
    try {
      const out = await importFiles(files, data.activities, data.companies, data.settings, setProgress);
      setOutcome(out);
      if (out.changed.length) await onSave(out.changed);
      if (out.detectedAddress && !data.settings.myAddresses.length) {
        await onSaveSettings({ ...data.settings, myAddresses: [out.detectedAddress] });
      }
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Import failed');
    } finally {
      setProgress(null);
    }
  };

  const s = outcome?.summary;
  const pct = progress && progress.total ? Math.round((progress.done / progress.total) * 100) : 0;

  return (
    <div className="stack">
      <section className="panel">
        <h2>Import from a Proton Mail export</h2>
        <ol className="steps small">
          <li>
            Run the free <strong>Proton Mail Export Tool</strong> (<code>proton-mail-export-cli</code>) and let it finish.
          </li>
          <li>Pick or drop the folder it wrote. Inbox and Sent are both read: mail you sent about a role counts as a contact.</li>
          <li>Check the Review tab for anything unclear.</li>
        </ol>
        <p className="muted small">
          Everything is read in this browser. Only mail from your claim start date{data.settings.claimStartDate ? ` (${shortDate(data.settings.claimStartDate)})` : ''} on
          is used, and mail imported before is skipped, so importing a newer export only adds what's new.
        </p>
        <div
          className={`dropzone ${dragging ? 'over' : ''}`}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={async (e) => {
            e.preventDefault();
            setDragging(false);
            run(await filesFromDrop(e.dataTransfer.items));
          }}
        >
          <p>Drop the export folder here, or</p>
          <label className="button file">
            Choose folder
            <input ref={input} type="file" multiple disabled={!!progress} onChange={(e) => run(Array.from(e.target.files ?? []))} />
          </label>
        </div>
        {progress && (
          <div className="progress-wrap">
            <div className="small muted">
              <Spinner />{' '}
              {progress.stage === 'headers'
                ? `Reading headers ${progress.done} of ${progress.total}`
                : progress.stage === 'bodies'
                  ? `Reading ${progress.done} of ${progress.total} likely matches`
                  : 'Sorting and saving…'}
            </div>
            <div className="progress">
              <span style={{ width: `${progress.stage === 'sorting' ? 100 : pct}%` }} />
            </div>
          </div>
        )}
        {error && <p className="error">{error}</p>}
      </section>

      {s && (
        <section className="panel">
          <h2>{saved ? 'Imported' : 'Import result'}</h2>
          <div className="stats">
            <div className="stat">
              <strong>{s.applications}</strong>
              <span>applications</span>
            </div>
            <div className="stat">
              <strong>{s.results}</strong>
              <span>results added to applications</span>
            </div>
            <div className="stat">
              <strong>{s.contacts}</strong>
              <span>sent emails to review</span>
            </div>
            <div className="stat">
              <strong>{s.ignored}</strong>
              <span>ignored (alerts, newsletters, other mail)</span>
            </div>
          </div>
          <p className="muted small">
            {s.files} files read
            {s.merged ? ` · ${s.merged} repeat confirmations merged` : ''}
            {s.alreadyImported ? ` · ${s.alreadyImported} imported before` : ''}
            {s.beforeClaim ? ` · ${s.beforeClaim} before the claim start` : ''}
            {s.unreadable ? ` · ${s.unreadable} couldn't be read` : ''}
            {outcome?.detectedAddress && !data.settings.myAddresses.length ? ` · your address looks like ${outcome.detectedAddress} (saved in settings)` : ''}
          </p>
          {s.unmatched.length > 0 && (
            <details>
              <summary className="small">{s.unmatched.length} follow-ups didn't match an application and were left out</summary>
              <ul className="plain-list small">
                {s.unmatched.map((u, i) => (
                  <li key={i}>
                    {shortDate(u.date)} · {u.from} · {u.subject} <span className="muted">({u.result})</span>
                  </li>
                ))}
              </ul>
            </details>
          )}
          {data.activities.some((a) => a.status === 'needs-review') && (
            <button className="active" onClick={onReview}>
              Go to Review
            </button>
          )}
        </section>
      )}
    </div>
  );
}

function AddPanel({ data, onSave, onSaveCompany }: { data: LogData; onSave: SaveRows; onSaveCompany: SaveCompany }) {
  const [draft, setDraft] = useState<Activity>(() => blankActivity());
  const [key, setKey] = useState(0);
  const [done, setDone] = useState<string | null>(null);
  const preset = (values: Partial<Activity>) => {
    setDraft(blankActivity(values));
    setKey((k) => k + 1);
  };
  return (
    <section className="panel">
      <h2>Add an activity</h2>
      <p className="muted small">For anything that didn't come through email: job fairs, WorkInTexas.com, Workforce Solutions visits, in-person applications, calls.</p>
      <div className="row-edit">
        {PRESETS.map((p) => (
          <button key={p.label} className="mini" onClick={() => preset(p.values)}>
            {p.label}
          </button>
        ))}
      </div>
      <ActivityForm
        key={key}
        initial={draft}
        companies={data.companies}
        submitLabel="Add to log"
        onSubmit={async (a, book) => {
          if (book) await onSaveCompany(book);
          await onSave([a]);
          setDone(`Added ${a.employer} on ${shortDate(a.date)}.`);
          setDraft(blankActivity());
          setKey((k) => k + 1);
        }}
      />
      {done && <p className="note">{done}</p>}
    </section>
  );
}

function Companies({ data, onSave, onReload }: { data: LogData; onSave: SaveCompany; onReload: () => void }) {
  const [edits, setEdits] = useState<Record<string, Company>>({});
  // Employers in the log with no address book entry, or an entry with no address.
  const missing = useMemo(() => {
    const names = new Map<string, string>();
    for (const a of data.activities) {
      if (a.status === 'rejected' || !a.employer) continue;
      const c = findCompany(data.companies, a.employer);
      if (!c?.address) names.set(companyKey(a.employer), c?.name ?? a.employer);
    }
    return [...names.values()].sort();
  }, [data]);

  const row = (c: Company) => {
    const k = companyKey(c.name);
    const e = edits[k] ?? c;
    const set = (patch: Partial<Company>) => setEdits((x) => ({ ...x, [k]: { ...e, ...patch } }));
    const dirty = !!edits[k];
    return (
      <li key={k} className="company-row">
        <strong>{c.name}</strong>
        <input placeholder="Street, city, state ZIP" value={e.address ?? ''} onChange={(ev) => set({ address: ev.target.value })} />
        <input placeholder="Website" value={e.website ?? ''} onChange={(ev) => set({ website: ev.target.value })} />
        <button
          className={dirty ? 'active' : ''}
          disabled={!dirty}
          onClick={async () => {
            await onSave({ name: c.name, address: e.address || null, website: e.website || null });
            setEdits((x) => {
              const { [k]: _, ...rest } = x;
              return rest;
            });
          }}
        >
          Save
        </button>
        {data.companies.some((x) => companyKey(x.name) === k) && (
          <button
            className="mini"
            onClick={async () => {
              if (!confirm(`Remove ${c.name} from the address book? Log rows keep their address.`)) return;
              await api(`/api/log/companies/${encodeURIComponent(c.name)}`, { method: 'DELETE' });
              onReload();
            }}
          >
            Remove
          </button>
        )}
      </li>
    );
  };

  return (
    <div className="stack">
      {missing.length > 0 && (
        <section className="panel">
          <h2>Missing an address</h2>
          <p className="muted small">TWC asks for the employer's address on every activity. Enter it once here and it fills in on every row for that employer.</p>
          <ul className="plain-list company-list">{missing.map((name) => row(findCompany(data.companies, name) ?? { name }))}</ul>
        </section>
      )}
      <section className="panel">
        <h2>Address book</h2>
        {data.companies.length === 0 && <p className="muted small">No employers saved yet.</p>}
        <ul className="plain-list company-list">{data.companies.filter((c) => c.address).map(row)}</ul>
      </section>
    </div>
  );
}

function ExportPanel({ data, onSaveSettings, onRestored }: { data: LogData; onSaveSettings: (s: LogSettings) => Promise<void>; onRestored: () => void }) {
  const [s, setS] = useState<LogSettings>(data.settings);
  const [addresses, setAddresses] = useState(data.settings.myAddresses.join(', '));
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const weeks = useMemo(() => {
    const start = data.settings.claimStartDate ?? data.activities.reduce((m, a) => (a.date < m ? a.date : m), todayInTexas());
    return weeksBetween(start, todayInTexas(), data.settings.weekStartsOn);
  }, [data]);
  const [week, setWeek] = useState(() => weeks[weeks.length - 1] ?? '');
  const pending = data.activities.filter((a) => a.status === 'needs-review').length;

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSaveSettings({
      ...s,
      myAddresses: addresses
        .split(/[\s,;]+/)
        .map((x) => x.trim())
        .filter(Boolean),
    });
    setMsg('Settings saved.');
  };

  const restore = async (file: File | undefined) => {
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      if (!Array.isArray(parsed.activities)) throw new Error('That file is not a log backup');
      if (!confirm(`Replace the whole log with this backup (${parsed.activities.length} activities)? This can't be undone.`)) return;
      await api('/api/log/restore', { body: parsed });
      setMsg('Backup restored.');
      onRestored();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Restore failed');
    }
  };

  const wrap = async (fn: () => Promise<void> | void) => {
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="stack">
      <section className="panel">
        <h2>Export</h2>
        <p className="muted small">
          Only confirmed rows are exported. The SSN line is left blank for you to fill in by hand.
          {pending > 0 && ` ${pending} rows are still waiting for review.`}
        </p>
        <div className="row-edit">
          <select value={week} onChange={(e) => setWeek(e.target.value)}>
            {[...weeks].reverse().map((w) => (
              <option key={w} value={w}>
                Week of {weekLabel(w)} ({activitiesInWeek(data.activities, w, data.settings).length})
              </option>
            ))}
          </select>
          <button disabled={busy || !week} onClick={() => wrap(() => downloadWeekPdf(data, [week]))}>
            PDF for that week
          </button>
        </div>
        <div className="row-edit">
          <button disabled={busy || !weeks.length} onClick={() => wrap(() => downloadWeekPdf(data, weeks))}>
            PDF, every week
          </button>
          <button disabled={busy || !weeks.length} onClick={() => wrap(() => downloadWorkbook(data, weeks))}>
            Spreadsheet (.xlsx), a tab per week
          </button>
          <button disabled={busy} onClick={() => downloadBackup(data)}>
            JSON backup
          </button>
          <label className="button file">
            Restore backup
            <input type="file" accept="application/json,.json" onChange={(e) => restore(e.target.files?.[0])} />
          </label>
        </div>
      </section>

      <form className="panel" onSubmit={save}>
        <h2>Settings</h2>
        <div className="grid2">
          <label className="field">
            Name on the log
            <input value={s.name} onChange={(e) => setS({ ...s, name: e.target.value })} />
          </label>
          <label className="field">
            Claim start date
            <input type="date" value={s.claimStartDate ?? ''} onChange={(e) => setS({ ...s, claimStartDate: e.target.value || null })} />
          </label>
          <label className="field">
            Work search activities required per week
            <input
              type="number"
              min={0}
              max={50}
              value={s.requiredPerWeek}
              onChange={(e) => setS({ ...s, requiredPerWeek: Number(e.target.value) })}
            />
            <span className="muted">Use the number in your TWC letter.</span>
          </label>
          <label className="field">
            Weeks start on
            <select value={s.weekStartsOn} onChange={(e) => setS({ ...s, weekStartsOn: Number(e.target.value) })}>
              {DAYS.map((d, i) => (
                <option key={d} value={i}>
                  {d}
                </option>
              ))}
            </select>
            <span className="muted">TWC weeks run Sunday to Saturday.</span>
          </label>
        </div>
        <label className="field">
          Your email addresses (so sent mail is recognized)
          <input value={addresses} onChange={(e) => setAddresses(e.target.value)} placeholder="you@proton.me" />
        </label>
        <div className="actions">
          <button type="submit" className="active">
            Save settings
          </button>
          {msg && <span className="muted small">{msg}</span>}
        </div>
      </form>
    </div>
  );
}

import { useState } from 'react';
import type { Activity, Company, Method } from './types';
import { METHODS, METHOD_LABELS } from './types';
import { findCompany } from './company';
import { todayInTexas } from './weeks';

const RESULTS = [
  'Submitted application',
  'Contacted by email',
  'Assessment requested',
  'Interview requested',
  'Interview scheduled',
  'Rejected',
  'Offer received',
  'No response yet',
  'Searched listings',
  'Registered',
  'Attended',
];

/** Common activities that never show up in email. */
export const PRESETS: Array<{ label: string; values: Partial<Activity> }> = [
  { label: 'WorkInTexas.com search', values: { employer: 'WorkInTexas.com', employerWebsite: 'https://www.workintexas.com', method: 'online', result: 'Searched listings' } },
  { label: 'WorkInTexas.com registration', values: { employer: 'WorkInTexas.com', employerWebsite: 'https://www.workintexas.com', method: 'online', result: 'Registered' } },
  { label: 'Workforce Solutions office visit', values: { employer: 'Workforce Solutions', method: 'workforce-office', result: 'Attended' } },
  { label: 'Job fair', values: { method: 'job-fair', result: 'Attended' } },
  { label: 'In-person application', values: { method: 'in-person', result: 'Submitted application' } },
  { label: 'Phone call', values: { method: 'phone', result: 'Spoke with contact' } },
];

export function blankActivity(values: Partial<Activity> = {}): Activity {
  return {
    id: crypto.randomUUID(),
    date: todayInTexas(),
    employer: '',
    jobTitle: '',
    method: 'online',
    result: 'Submitted application',
    source: 'manual',
    sourceMessageIds: [],
    status: 'confirmed',
    ...values,
  };
}

export interface ActivityFormProps {
  initial: Activity;
  companies: Company[];
  submitLabel: string;
  onSubmit: (a: Activity, saveToBook: Company | null) => Promise<void> | void;
  onCancel?: () => void;
}

export default function ActivityForm({ initial, companies, submitLabel, onSubmit, onCancel }: ActivityFormProps) {
  const [a, setA] = useState<Activity>(initial);
  const [toBook, setToBook] = useState(true);
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof Activity>(k: K, v: Activity[K]) => setA((x) => ({ ...x, [k]: v }));

  const known = findCompany(companies, a.employer);
  // Picking an employer from the address book fills its address.
  const setEmployer = (name: string) => {
    const c = findCompany(companies, name);
    setA((x) => ({
      ...x,
      employer: name,
      employerAddress: x.employerAddress || c?.address || null,
      employerWebsite: x.employerWebsite || c?.website || null,
    }));
  };
  const bookChanged =
    !!a.employer.trim() &&
    !!(a.employerAddress || a.employerWebsite) &&
    (!known || (known.address ?? '') !== (a.employerAddress ?? '') || (known.website ?? '') !== (a.employerWebsite ?? ''));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await onSubmit(
        { ...a, employer: a.employer.trim(), jobTitle: a.jobTitle.trim() },
        bookChanged && toBook ? { name: a.employer.trim(), address: a.employerAddress || null, website: a.employerWebsite || null } : null
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="log-form" onSubmit={submit}>
      <div className="grid2">
        <label className="field">
          Date
          <input type="date" required value={a.date} onChange={(e) => set('date', e.target.value)} />
        </label>
        <label className="field">
          How
          <select value={a.method} onChange={(e) => set('method', e.target.value as Method)}>
            {METHODS.map((m) => (
              <option key={m} value={m}>
                {METHOD_LABELS[m]}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Employer or resource
          <input required list="log-companies" value={a.employer} onChange={(e) => setEmployer(e.target.value)} />
        </label>
        <label className="field">
          Type of job sought
          <input value={a.jobTitle} onChange={(e) => set('jobTitle', e.target.value)} placeholder="e.g. Software Engineer" />
        </label>
        <label className="field">
          Employer address
          <input value={a.employerAddress ?? ''} onChange={(e) => set('employerAddress', e.target.value)} placeholder="Street, city, state ZIP" />
        </label>
        <label className="field">
          Website
          <input value={a.employerWebsite ?? ''} onChange={(e) => set('employerWebsite', e.target.value)} placeholder="https://" />
        </label>
        <label className="field">
          Person contacted
          <input value={a.contactPerson ?? ''} onChange={(e) => set('contactPerson', e.target.value)} placeholder="Name and title, if any" />
        </label>
        <label className="field">
          Result
          <input required list="log-results" value={a.result} onChange={(e) => set('result', e.target.value)} />
        </label>
      </div>
      <datalist id="log-companies">
        {companies.map((c) => (
          <option key={c.name} value={c.name} />
        ))}
      </datalist>
      <datalist id="log-results">
        {RESULTS.map((r) => (
          <option key={r} value={r} />
        ))}
      </datalist>
      {bookChanged && (
        <label className="toggle small">
          <input type="checkbox" checked={toBook} onChange={(e) => setToBook(e.target.checked)} />
          {known ? 'Update' : 'Save'} this address in Companies so it fills in next time
        </label>
      )}
      <div className="actions">
        <button type="submit" className="active" disabled={busy}>
          {busy ? 'Saving…' : submitLabel}
        </button>
        {onCancel && (
          <button type="button" onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}

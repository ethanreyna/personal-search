// Turns an export folder into log rows: read headers, keep what's in the
// claim period and not imported before, read bodies only where needed,
// classify, then match follow-ups to the applications they belong to.
import { CONFIRM_AT, classify, followUpText, wantsBody } from './classify';
import { companyKey, textNamesEmployer, withCompanyDetails } from './company';
import { readBody, readHeaders, type HeaderInfo } from './eml';
import type { Activity, Company, LogSettings, MailMessage } from './types';
import { addDays, texasDate } from './weeks';

export interface ImportSummary {
  files: number;
  unreadable: number;
  beforeClaim: number;
  alreadyImported: number;
  applications: number;
  merged: number;
  results: number;
  contacts: number;
  ignored: number;
  /** Follow-ups that didn't match any application, so nothing was changed. */
  unmatched: Array<{ date: string; from: string; subject: string; result: string }>;
}

export interface ImportOutcome {
  /** New and changed rows, ready to save. */
  changed: Activity[];
  summary: ImportSummary;
  /** Your address, when it had to be worked out from the mail. */
  detectedAddress?: string;
}

const evidence = (m: MailMessage) => `${m.sent ? 'To' : 'From'}: ${m.sent ? m.to.map((t) => t.name || t.address).join(', ') : m.fromName || m.fromAddress} · ${m.subject}`.slice(0, 400);

const newId = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);

/**
 * Classifies messages (already read, bodies filled in where wanted) against the
 * rows already in the log. Pure, so the tests can drive it directly.
 */
export function processMessages(
  messages: MailMessage[],
  existing: Activity[],
  companies: Company[]
): { changed: Activity[]; summary: Omit<ImportSummary, 'files' | 'unreadable' | 'beforeClaim' | 'alreadyImported'> } {
  const rows = new Map(existing.map((a) => [a.id, { ...a }]));
  const changed = new Set<string>();
  const summary = { applications: 0, merged: 0, results: 0, contacts: 0, ignored: 0, unmatched: [] as ImportSummary['unmatched'] };

  for (const m of [...messages].sort((a, b) => a.date.localeCompare(b.date))) {
    const c = classify(m);
    const date = texasDate(m.date);

    if (c.kind === 'noise') {
      summary.ignored++;
      continue;
    }

    if (c.kind === 'application') {
      // The same application often confirms twice (the board and the employer); log it once.
      const days = (a: Activity) => Math.abs(Date.parse(a.date) - Date.parse(date)) / 86400_000;
      const sameEmployer = (a: Activity) => a.status !== 'rejected' && !!a.employer && companyKey(a.employer) === companyKey(c.employer);
      const twin =
        // A listing marked Applied on the dashboard: titles are often worded differently in the email.
        [...rows.values()].find((a) => a.source === 'listing' && a.sourceMessageIds.length === 0 && sameEmployer(a) && days(a) <= 14) ??
        [...rows.values()].find(
          (a) =>
            sameEmployer(a) &&
            (!c.jobTitle || !a.jobTitle || a.jobTitle.toLowerCase() === c.jobTitle.toLowerCase()) &&
            days(a) <= 3
        );
      if (twin) {
        if (twin.source === 'listing' && twin.sourceMessageIds.length === 0) {
          // The confirmation email says when you actually applied.
          twin.date = date;
          twin.evidence = evidence(m);
          if (twin.status === 'needs-review' && twin.employer && twin.jobTitle) twin.status = 'confirmed';
        }
        twin.sourceMessageIds = [...twin.sourceMessageIds, m.messageId];
        if (!twin.jobTitle && c.jobTitle) twin.jobTitle = c.jobTitle;
        changed.add(twin.id);
        summary.merged++;
        continue;
      }
      const ok = c.confidence >= CONFIRM_AT && !!c.employer && !!c.jobTitle;
      const row = withCompanyDetails(
        {
          id: newId(),
          date,
          employer: c.employer,
          jobTitle: c.jobTitle,
          method: 'online',
          result: 'Submitted application',
          source: 'email-import',
          sourceMessageIds: [m.messageId],
          evidence: evidence(m),
          confidence: c.confidence,
          status: ok ? 'confirmed' : 'needs-review',
        },
        companies
      );
      rows.set(row.id, row);
      changed.add(row.id);
      summary.applications++;
      continue;
    }

    if (c.kind === 'contact') {
      const row = withCompanyDetails(
        {
          id: newId(),
          date,
          employer: c.employer,
          contactPerson: c.contactPerson,
          jobTitle: c.jobTitle,
          method: 'email',
          result: 'Contacted by email',
          source: 'email-import',
          sourceMessageIds: [m.messageId],
          evidence: evidence(m),
          confidence: c.confidence,
          status: 'needs-review',
        },
        companies
      );
      rows.set(row.id, row);
      changed.add(row.id);
      summary.contacts++;
      continue;
    }

    // A follow-up updates the latest application it names, from up to a day after it.
    const text = followUpText(m);
    const latest = addDays(date, 1);
    const match = [...rows.values()]
      .filter((a) => a.status !== 'rejected' && a.date <= latest && a.employer && textNamesEmployer(text, a.employer))
      .sort((a, b) => b.date.localeCompare(a.date) || companyKey(b.employer).length - companyKey(a.employer).length)[0];
    if (!match) {
      summary.unmatched.push({ date, from: m.fromName || m.fromAddress, subject: m.subject, result: c.result });
      continue;
    }
    match.result = c.result;
    match.sourceMessageIds = [...match.sourceMessageIds, m.messageId];
    changed.add(match.id);
    summary.results++;
  }

  return { changed: [...changed].map((id) => rows.get(id)!), summary };
}

/** The address most of the mail was sent to: almost always your own. */
function detectOwnAddress(headers: HeaderInfo[]): string | undefined {
  const counts = new Map<string, number>();
  for (const h of headers) {
    const seen = new Set([...h.deliveredTo, ...h.to.map((t) => t.address)]);
    for (const a of seen) counts.set(a, (counts.get(a) ?? 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
}

async function inBatches<T, R>(items: T[], size: number, fn: (t: T) => Promise<R>, onDone: (n: number) => void): Promise<R[]> {
  const out: R[] = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(...(await Promise.all(items.slice(i, i + size).map(fn))));
    onDone(Math.min(i + size, items.length));
  }
  return out;
}

export type Progress = { stage: 'headers' | 'bodies' | 'sorting'; done: number; total: number };

export async function importFiles(
  files: File[],
  existing: Activity[],
  companies: Company[],
  settings: LogSettings,
  onProgress: (p: Progress) => void
): Promise<ImportOutcome> {
  const emls = files.filter((f) => f.name.toLowerCase().endsWith('.eml'));

  const read = await inBatches(
    emls,
    40,
    async (f) => {
      try {
        return { file: f, h: await readHeaders(f) };
      } catch {
        return { file: f, h: null };
      }
    },
    (done) => onProgress({ stage: 'headers', done, total: emls.length })
  );
  const ok = read.filter((r): r is { file: File; h: HeaderInfo } => !!r.h);

  let mine = settings.myAddresses;
  let detectedAddress: string | undefined;
  if (!mine.length) {
    detectedAddress = detectOwnAddress(ok.map((r) => r.h));
    mine = detectedAddress ? [detectedAddress] : [];
  }

  const seen = new Set(existing.flatMap((a) => a.sourceMessageIds));
  const start = settings.claimStartDate;
  let beforeClaim = 0;
  let alreadyImported = 0;
  const fresh: Array<{ file: File; h: HeaderInfo }> = [];
  for (const r of ok) {
    if (start && texasDate(r.h.date) < start) {
      beforeClaim++;
      continue;
    }
    // The same message can sit in more than one folder of the export.
    if (seen.has(r.h.messageId)) {
      alreadyImported++;
      continue;
    }
    seen.add(r.h.messageId);
    r.h.sent = mine.includes(r.h.fromAddress);
    fresh.push(r);
  }

  const needBody = fresh.filter((r) => wantsBody(r.h));
  await inBatches(
    needBody,
    10,
    async (r) => {
      try {
        r.h.body = await readBody(r.file);
      } catch {
        /* keep what the headers gave */
      }
    },
    (done) => onProgress({ stage: 'bodies', done, total: needBody.length })
  );

  onProgress({ stage: 'sorting', done: 0, total: fresh.length });
  const { changed, summary } = processMessages(
    fresh.map((r) => r.h),
    existing,
    companies
  );
  // Bodies are dropped here; only the extracted rows leave this function.
  for (const r of fresh) delete r.h.body;

  return {
    changed,
    detectedAddress,
    summary: { files: emls.length, unreadable: read.length - ok.length, beforeClaim, alreadyImported, ...summary },
  };
}

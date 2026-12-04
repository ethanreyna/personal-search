// TWC work search log storage. The browser does the email parsing; the
// server only stores the finished rows, the employer address book and the
// log settings for each account.

export const METHODS = ['online', 'email', 'in-person', 'phone', 'job-fair', 'workforce-office', 'other'] as const;
export const STATUSES = ['needs-review', 'confirmed', 'rejected'] as const;
export const SOURCES = ['email-import', 'manual', 'listing'] as const;

export interface WorkActivity {
  id: string;
  date: string;
  employer: string;
  employerAddress?: string | null;
  employerWebsite?: string | null;
  contactPerson?: string | null;
  jobTitle: string;
  method: (typeof METHODS)[number];
  result: string;
  source: (typeof SOURCES)[number];
  sourceMessageIds: string[];
  evidence?: string | null;
  confidence?: number | null;
  status: (typeof STATUSES)[number];
  listingId?: string | null;
}

export interface WorkCompany {
  name: string;
  address?: string | null;
  website?: string | null;
}

export interface WorkLogSettings {
  claimStartDate: string | null;
  requiredPerWeek: number;
  /** 0 = Sunday ... 6 = Saturday. */
  weekStartsOn: number;
  name: string;
  /** Your own addresses, so sent mail can be told apart from received mail. */
  myAddresses: string[];
}

export const DEFAULT_SETTINGS: WorkLogSettings = {
  claimStartDate: null,
  requiredPerWeek: 5,
  weekStartsOn: 0,
  name: '',
  myAddresses: [],
};

/** Normalized employer name, used to match an address book entry. */
export function companyKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/\b(inc|llc|ltd|corp|corporation|co|company|l\.?p|plc)\b\.?/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const str = (v: unknown, max = 500): string => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const optStr = (v: unknown, max = 500): string | null => str(v, max) || null;
const isoDate = (v: unknown): string | null => {
  const s = str(v, 40);
  return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : null;
};
const oneOf = <T extends readonly string[]>(list: T, v: unknown, fallback: T[number]): T[number] =>
  (list as readonly string[]).includes(v as string) ? (v as T[number]) : fallback;

export function cleanSettings(raw: unknown): WorkLogSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const required = Number(r.requiredPerWeek);
  const start = Number(r.weekStartsOn);
  return {
    claimStartDate: isoDate(r.claimStartDate),
    requiredPerWeek: Number.isFinite(required) && required >= 0 && required <= 50 ? Math.round(required) : DEFAULT_SETTINGS.requiredPerWeek,
    weekStartsOn: Number.isInteger(start) && start >= 0 && start <= 6 ? start : 0,
    name: str(r.name, 120),
    myAddresses: (Array.isArray(r.myAddresses) ? r.myAddresses : [])
      .map((a) => str(a, 200).toLowerCase())
      .filter((a) => a.includes('@'))
      .slice(0, 10),
  };
}

export function cleanActivity(raw: unknown): WorkActivity | null {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const id = str(r.id, 120);
  const date = isoDate(r.date);
  if (!id || !date) return null;
  const confidence = Number(r.confidence);
  return {
    id,
    date,
    employer: str(r.employer, 200),
    employerAddress: optStr(r.employerAddress, 300),
    employerWebsite: optStr(r.employerWebsite, 300),
    contactPerson: optStr(r.contactPerson, 200),
    jobTitle: str(r.jobTitle, 200),
    method: oneOf(METHODS, r.method, 'online'),
    result: str(r.result, 300),
    source: oneOf(SOURCES, r.source, 'manual'),
    sourceMessageIds: (Array.isArray(r.sourceMessageIds) ? r.sourceMessageIds : []).map((m) => str(m, 300)).filter(Boolean).slice(0, 50),
    evidence: optStr(r.evidence, 400),
    confidence: Number.isFinite(confidence) ? Math.max(0, Math.min(1, confidence)) : null,
    status: oneOf(STATUSES, r.status, 'needs-review'),
    listingId: optStr(r.listingId, 300),
  };
}

export function cleanCompany(raw: unknown): WorkCompany | null {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const name = str(r.name, 200);
  if (!name || !companyKey(name)) return null;
  return { name, address: optStr(r.address, 300), website: optStr(r.website, 300) };
}

const rowToActivity = (r: any): WorkActivity => ({
  id: r.id,
  date: r.date,
  employer: r.employer,
  employerAddress: r.employer_address,
  employerWebsite: r.employer_website,
  contactPerson: r.contact_person,
  jobTitle: r.job_title,
  method: r.method,
  result: r.result,
  source: r.source,
  sourceMessageIds: JSON.parse(r.source_message_ids || '[]'),
  evidence: r.evidence,
  confidence: r.confidence,
  status: r.status,
  listingId: r.listing_id,
});

export async function getSettings(db: D1Database, userId: number): Promise<WorkLogSettings> {
  const row = await db.prepare('SELECT work_log_json FROM users WHERE id = ?').bind(userId).first<{ work_log_json: string | null }>();
  try {
    return cleanSettings(row?.work_log_json ? JSON.parse(row.work_log_json) : {});
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export async function saveSettings(db: D1Database, userId: number, s: WorkLogSettings): Promise<void> {
  await db.prepare('UPDATE users SET work_log_json = ? WHERE id = ?').bind(JSON.stringify(s), userId).run();
}

export async function listActivities(db: D1Database, userId: number): Promise<WorkActivity[]> {
  const { results } = await db
    .prepare('SELECT * FROM work_activities WHERE user_id = ? ORDER BY date DESC, created_at DESC')
    .bind(userId)
    .all();
  return results.map(rowToActivity);
}

export async function listCompanies(db: D1Database, userId: number): Promise<WorkCompany[]> {
  const { results } = await db
    .prepare('SELECT name, address, website FROM work_companies WHERE user_id = ? ORDER BY name COLLATE NOCASE')
    .bind(userId)
    .all<WorkCompany>();
  return results;
}

const UPSERT_ACTIVITY = `INSERT INTO work_activities
  (id, user_id, date, employer, employer_address, employer_website, contact_person, job_title, method, result,
   source, source_message_ids, evidence, confidence, status, listing_id)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT(id) DO UPDATE SET
    date = excluded.date, employer = excluded.employer, employer_address = excluded.employer_address,
    employer_website = excluded.employer_website, contact_person = excluded.contact_person,
    job_title = excluded.job_title, method = excluded.method, result = excluded.result,
    source_message_ids = excluded.source_message_ids, evidence = excluded.evidence,
    confidence = excluded.confidence, status = excluded.status, listing_id = excluded.listing_id,
    updated_at = datetime('now')
  WHERE work_activities.user_id = excluded.user_id`;

/** Inserts or updates rows in one batch per 100. Rows owned by another account are left alone. */
export async function upsertActivities(db: D1Database, userId: number, rows: WorkActivity[]): Promise<void> {
  const stmt = db.prepare(UPSERT_ACTIVITY);
  for (let i = 0; i < rows.length; i += 100) {
    await db.batch(
      rows.slice(i, i + 100).map((a) =>
        stmt.bind(
          a.id, userId, a.date, a.employer, a.employerAddress ?? null, a.employerWebsite ?? null, a.contactPerson ?? null,
          a.jobTitle, a.method, a.result, a.source, JSON.stringify(a.sourceMessageIds), a.evidence ?? null,
          a.confidence ?? null, a.status, a.listingId ?? null
        )
      )
    );
  }
}

export async function deleteActivity(db: D1Database, userId: number, id: string): Promise<void> {
  await db.prepare('DELETE FROM work_activities WHERE id = ? AND user_id = ?').bind(id, userId).run();
}

export async function upsertCompanies(db: D1Database, userId: number, rows: WorkCompany[]): Promise<void> {
  const stmt = db.prepare(
    `INSERT INTO work_companies (user_id, name_key, name, address, website) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(user_id, name_key) DO UPDATE SET name = excluded.name, address = excluded.address, website = excluded.website`
  );
  for (let i = 0; i < rows.length; i += 100) {
    await db.batch(rows.slice(i, i + 100).map((c) => stmt.bind(userId, companyKey(c.name), c.name, c.address ?? null, c.website ?? null)));
  }
}

export async function deleteCompany(db: D1Database, userId: number, name: string): Promise<void> {
  await db.prepare('DELETE FROM work_companies WHERE user_id = ? AND name_key = ?').bind(userId, companyKey(name)).run();
}

/** Replaces the whole log with a backup. */
export async function restoreLog(
  db: D1Database,
  userId: number,
  data: { settings: WorkLogSettings; activities: WorkActivity[]; companies: WorkCompany[] }
): Promise<void> {
  await db.batch([
    db.prepare('DELETE FROM work_activities WHERE user_id = ?').bind(userId),
    db.prepare('DELETE FROM work_companies WHERE user_id = ?').bind(userId),
  ]);
  await saveSettings(db, userId, data.settings);
  await upsertActivities(db, userId, data.activities);
  await upsertCompanies(db, userId, data.companies);
}

/** Today's date in Texas, for activities logged from the dashboard. */
export function texasToday(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago' }).format(new Date());
}

/**
 * Un-marking a listing (a mis-click on Applied) removes the row it added, unless
 * an email import has since merged a confirmation into it.
 */
export async function unlogListing(db: D1Database, userId: number, listingId: string): Promise<void> {
  await db
    .prepare(`DELETE FROM work_activities WHERE id = ? AND user_id = ? AND source = 'listing' AND source_message_ids = '[]'`)
    .bind(`${userId}:listing:${listingId}`, userId)
    .run();
}

/** Marking a listing Applied adds it to the log once, with the address from the address book if there is one. */
export async function logAppliedListing(db: D1Database, userId: number, listingId: string): Promise<void> {
  const listing = await db
    .prepare('SELECT title, company, url FROM listings WHERE id = ? AND user_id = ?')
    .bind(listingId, userId)
    .first<{ title: string; company: string | null; url: string }>();
  if (!listing) return;
  const employer = listing.company ?? '';
  const book = employer
    ? await db
        .prepare('SELECT address, website FROM work_companies WHERE user_id = ? AND name_key = ?')
        .bind(userId, companyKey(employer))
        .first<{ address: string | null; website: string | null }>()
    : null;
  await db
    .prepare(
      `INSERT OR IGNORE INTO work_activities
        (id, user_id, date, employer, employer_address, employer_website, job_title, method, result, source, status, listing_id, evidence)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'online', 'Submitted application', 'listing', 'confirmed', ?, ?)`
    )
    .bind(
      `${userId}:listing:${listingId}`,
      userId,
      texasToday(),
      employer,
      book?.address ?? null,
      book?.website ?? null,
      listing.title,
      listingId,
      `Marked Applied on ${listing.url}`.slice(0, 400)
    )
    .run();
}

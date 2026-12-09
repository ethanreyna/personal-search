import { Hono, type Context } from 'hono';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import type { Env, ProfileDocument, SearchParams } from './sources/types';
import { fetchAllSources, searchSources, sourceCatalog } from './sources';
import type { SearchEvent } from './sources/trace';
import { checkPosting, checkSome, closeExpired, closeMissingBoardPostings } from './liveness';
import { findPosterEmail } from './contact';
import { draftOutreach } from './draft';
import { tailorDocument } from './document';
import { writeLetter } from './letter';
import { parseWordList } from './experience';
import {
  cleanActivity,
  cleanCompany,
  cleanSettings,
  deleteActivity,
  deleteCompany,
  getSettings,
  listActivities,
  listCompanies,
  logAppliedListing,
  unlogListing,
  restoreLog,
  saveSettings,
  upsertActivities,
  upsertCompanies,
  type WorkActivity,
  type WorkCompany,
} from './worklog';
import { cleanAttempt, deleteProblem, getAttemptCode, listAttempts, listProblems, saveAttempt, saveProblem, saveReview } from './practice';
import { generateProblem, reviewAttempt, type GenerateRequest } from './practice-ai';
import { answerFeedback, generateQuestionSet } from './interview-ai';
import { deleteAnswer, deleteSet, getAnswer, getSet, listAnswers, listSets, saveAnswer, saveFeedback, saveSet, setForListing } from './interview';
import { importProfilePdf, MAX_PDF_BYTES } from './profile-import';
import { cleanCriteria, cleanDocument } from './profile';
import {
  backfillDerived,
  rescoreListings,
  pruneStale,
  upsertListing,
  getListings,
  getListing,
  setListingStatus,
  setContact,
  setDraft,
  setTailoredDocument,
  setLetter,
  recordSyncRun,
  listPersonalizations,
  getPersonalization,
  createPersonalization,
  deletePersonalization,
  markDuplicates,
  getDigest,
  setOpenStatus,
  nextAccountToSync,
  markSynced,
  type OutputTable,
} from './db';
import { getCriteria, getDocumentSource, savedCriteria } from './criteria';
import {
  SESSION_COOKIE,
  USERNAME_RE,
  MIN_PASSWORD,
  createSession,
  createUser,
  deleteSession,
  findUser,
  sameText,
  setPassword,
  setUserCriteria,
  setUserDocument,
  userForSession,
  verifyPassword,
  type User,
} from './auth';

type App = { Bindings: Env; Variables: { user: User } };
const app = new Hono<App>();

const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err));

async function startSession(c: Context<App>, userId: number) {
  const { token, maxAge } = await createSession(c.env.DB, userId);
  setCookie(c, SESSION_COOKIE, token, { httpOnly: true, secure: true, sameSite: 'Lax', path: '/', maxAge });
}

// --- Accounts (no session needed) ---

app.post('/api/auth/login', async (c) => {
  const { username, password } = await c.req.json<{ username?: string; password?: string }>();
  if (!username || !password) return c.json({ error: 'Enter a username and password' }, 400);
  const user = await findUser(c.env.DB, username);

  let ok = false;
  if (user?.pass_hash) {
    ok = await verifyPassword(password, user.pass_hash);
  } else if (user && c.env.ACCESS_PASSWORD) {
    // The original account has no password row yet: accept the old shared password once and store it.
    ok = sameText(password, c.env.ACCESS_PASSWORD);
    if (ok) await setPassword(c.env.DB, user.id, password);
  }
  if (!user || !ok) return c.json({ error: 'Wrong username or password' }, 401);

  await startSession(c, user.id);
  return c.json({ username: user.username });
});

app.post('/api/auth/signup', async (c) => {
  const { username, password, invite } = await c.req.json<{ username?: string; password?: string; invite?: string }>();
  if (!c.env.INVITE_CODE) return c.json({ error: 'Sign-up is closed' }, 403);
  if (!invite || !sameText(invite.trim(), c.env.INVITE_CODE)) return c.json({ error: 'That invite code is not valid' }, 403);
  if (!username || !USERNAME_RE.test(username.trim())) {
    return c.json({ error: 'Usernames are 3 to 32 letters, numbers, dots, dashes or underscores' }, 400);
  }
  if (!password || password.length < MIN_PASSWORD) {
    return c.json({ error: `Passwords need at least ${MIN_PASSWORD} characters` }, 400);
  }
  if (await findUser(c.env.DB, username)) return c.json({ error: 'That username is taken' }, 409);

  const id = await createUser(c.env.DB, username, password);
  await startSession(c, id);
  return c.json({ username: username.trim() });
});

app.post('/api/auth/logout', async (c) => {
  await deleteSession(c.env.DB, getCookie(c, SESSION_COOKIE));
  deleteCookie(c, SESSION_COOKIE, { path: '/', secure: true });
  return c.json({ ok: true });
});

// Every other API route needs a signed-in account. The page itself is public
// so the sign-in screen can load; it holds no data.
app.use('/api/*', async (c, next) => {
  const user = await userForSession(c.env.DB, getCookie(c, SESSION_COOKIE));
  if (!user) return c.json({ error: 'Sign in first' }, 401);
  c.set('user', user);
  await next();
});

app.get('/api/auth/me', (c) => {
  const user = c.get('user');
  return c.json({
    username: user.username,
    hasDocument: !!getDocumentSource(user),
    hasCriteria: !!savedCriteria(user),
  });
});

app.put('/api/auth/password', async (c) => {
  const user = c.get('user');
  const { current, next } = await c.req.json<{ current?: string; next?: string }>();
  if (!current || !user.pass_hash || !(await verifyPassword(current, user.pass_hash))) {
    return c.json({ error: 'Current password is wrong' }, 403);
  }
  if (!next || next.length < MIN_PASSWORD) return c.json({ error: `Passwords need at least ${MIN_PASSWORD} characters` }, 400);
  await setPassword(c.env.DB, user.id, next);
  return c.json({ ok: true });
});

// --- Profile: the account's document and criteria ---

app.get('/api/profile', (c) => {
  const user = c.get('user');
  return c.json({
    username: user.username,
    document: user.document_json ? JSON.parse(user.document_json) : null,
    criteria: savedCriteria(user) ?? null,
  });
});

app.put('/api/profile/document', async (c) => {
  try {
    const doc = cleanDocument(await c.req.json());
    await setUserDocument(c.env.DB, c.get('user').id, doc);
    return c.json(doc);
  } catch (err) {
    return c.json({ error: errorText(err) }, 400);
  }
});

app.put('/api/profile/criteria', async (c) => {
  try {
    const criteria = cleanCriteria(await c.req.json());
    await setUserCriteria(c.env.DB, c.get('user').id, criteria);
    return c.json(criteria);
  } catch (err) {
    return c.json({ error: errorText(err) }, 400);
  }
});

// Reads an uploaded PDF into document fields and suggested criteria. Nothing is saved here.
app.post('/api/profile/import', async (c) => {
  const { data } = await c.req.json<{ data?: string }>();
  if (!data || !data.startsWith('JVBER')) return c.json({ error: 'Upload a PDF file' }, 400);
  if ((data.length * 3) / 4 > MAX_PDF_BYTES) return c.json({ error: 'That PDF is over 5 MB' }, 400);
  try {
    return c.json(await importProfilePdf(c.env, data));
  } catch (err) {
    return c.json({ error: errorText(err) }, 502);
  }
});

// --- Listings ---

const num = (v: string | undefined) => (v && !isNaN(Number(v)) ? Number(v) : undefined);

app.get('/api/listings', async (c) => {
  const user = c.get('user');
  const q = (k: string) => c.req.query(k) || undefined;
  // Catch up rows stored before derived columns existed, and re-score
  // anything computed with older criteria. Both are no-ops once done.
  await backfillDerived(c.env.DB);
  await rescoreListings(c.env.DB, user.id, getCriteria(user));
  const rows = await getListings(c.env.DB, user.id, {
    status: q('status'),
    minScore: num(q('minScore')),
    limit: num(q('limit')),
    source: q('source'),
    maxApplicants: num(q('maxApplicants')),
    strictApplicants: q('strictApplicants') === '1',
    postedWithinDays: num(q('postedWithinDays')),
    hasPoster: q('hasPoster') === '1',
    maxYears: num(q('maxYears')),
    excludeTitleWords: parseWordList(q('excludeTitle')),
    excludeDescriptionWords: parseWordList(q('excludeText')),
    sort: q('sort'),
    englishOnly: q('englishOnly') === '1',
    hideClosed: q('hideClosed') === '1',
    payListed: q('payListed') === '1',
    includeDuplicates: q('includeDuplicates') === '1',
    tier: q('tier'),
  });
  return c.json(rows);
});

// On-demand keyword search across every configured source. Posting age,
// location and remote are passed to each source; the applicant cap and word
// filters are applied when listing results.
app.post('/api/search', async (c) => {
  const user = c.get('user');
  const body = await c.req.json<SearchParams>();
  if (!body.keywords?.trim()) return c.json({ error: 'keywords required' }, 400);

  // The response is a stream of JSON lines (one SearchEvent each), so the
  // dashboard can show each request and result as it comes in.
  const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
  const writer = writable.getWriter();
  const encoder = new TextEncoder();
  let open = true;
  const send = (e: SearchEvent) => {
    if (!open) return;
    writer.write(encoder.encode(JSON.stringify(e) + '\n')).catch(() => {
      open = false; // the page went away; keep saving results anyway
    });
  };
  // Keeps the connection from idling out during the slow LinkedIn run.
  const ping = setInterval(() => send({ t: 'ping' }), 15_000);

  const work = (async () => {
    try {
      const startedAt = new Date().toISOString();
      const criteria = getCriteria(user);
      const result = await searchSources(
        c.env,
        { ...body, keywords: body.keywords.trim(), titles: undefined },
        { disabled: criteria.disabledSources, boards: criteria.boards, onEvent: send }
      );
      send({ t: 'saving', count: result.listings.length });
      for (const l of result.listings) {
        await upsertListing(c.env.DB, user.id, l, criteria);
      }
      await backfillDerived(c.env.DB);
      await markDuplicates(c.env.DB, user.id);
      await closeMissingBoardPostings(c.env.DB, user.id, result.boardResults);
      await recordSyncRun(c.env.DB, user.id, startedAt, new Date().toISOString(), result.ok, result.failed, result.listings.length);
      if (result.ok.length === 0) send({ t: 'error', message: 'Every source failed' });
      send({ t: 'done', processed: result.listings.length, counts: result.counts, errors: result.errors });
    } catch (err) {
      send({ t: 'error', message: errorText(err) });
    } finally {
      clearInterval(ping);
      open = false;
      await writer.close().catch(() => {});
    }
  })();
  c.executionCtx.waitUntil(work);

  return new Response(readable, {
    headers: { 'Content-Type': 'application/x-ndjson', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
  });
});

app.post('/api/listings/:id/contact', async (c) => {
  const user = c.get('user');
  const id = c.req.param('id');
  const row = await getListing(c.env.DB, user.id, id);
  if (!row) return c.json({ error: 'not found' }, 404);

  const result = await findPosterEmail(c.env, row as any);
  // Don't persist transient errors (bad key, rate limit) so a retry is possible.
  if (result.status !== 'error') {
    await setContact(c.env.DB, user.id, id, result.email, result.status, result.score ?? null);
  }
  return c.json(result, result.status === 'error' ? 502 : 200);
});

app.post('/api/listings/:id/draft', async (c) => {
  const user = c.get('user');
  const id = c.req.param('id');
  const row = await getListing(c.env.DB, user.id, id);
  if (!row) return c.json({ error: 'not found' }, 404);

  const profile = savedCriteria(user)?.outreach;
  if (!profile?.name || !profile.background?.length) {
    return c.json({ error: 'Add your name and background notes on the Profile page first' }, 400);
  }
  try {
    const draft = await draftOutreach(c.env, profile, row as any);
    await setDraft(c.env.DB, user.id, id, draft.subject, draft.body);
    return c.json(draft);
  } catch (err) {
    return c.json({ error: errorText(err) }, 502);
  }
});

// Save manual edits to a draft.
app.put('/api/listings/:id/draft', async (c) => {
  const body = await c.req.json<{ subject: string; body: string }>();
  await setDraft(c.env.DB, c.get('user').id, c.req.param('id'), body.subject ?? '', body.body ?? '');
  return c.json({ ok: true });
});

app.post('/api/listings/:id/status', async (c) => {
  const body = await c.req.json<{ status: string }>();
  const userId = c.get('user').id;
  await setListingStatus(c.env.DB, userId, c.req.param('id'), body.status);
  // Applying from the dashboard counts toward the TWC work search log.
  if (body.status === 'applied') await logAppliedListing(c.env.DB, userId, c.req.param('id'));
  else await unlogListing(c.env.DB, userId, c.req.param('id'));
  return c.json({ ok: true });
});

// Practice: code runs in the browser; submitted attempts are kept here.
app.get('/api/practice/attempts', async (c) => {
  return c.json(await listAttempts(c.env.DB, c.get('user').id, c.req.query('problem') || undefined));
});

app.post('/api/practice/attempts', async (c) => {
  const attempt = cleanAttempt(await c.req.json());
  if (!attempt) return c.json({ error: 'Missing problem, language, code or test counts' }, 400);
  return c.json(await saveAttempt(c.env.DB, c.get('user').id, attempt));
});

// Problems Claude wrote for this account. Drafts come back unsaved: the browser
// runs the reference solution against the tests and saves the problem only if all pass.
app.get('/api/practice/problems', async (c) => c.json(await listProblems(c.env.DB, c.get('user').id)));

app.post('/api/practice/problems/generate', async (c) => {
  const body = await c.req.json<Partial<GenerateRequest>>();
  const difficulty = body.difficulty === 'easy' || body.difficulty === 'hard' ? body.difficulty : 'medium';
  const topic = typeof body.topic === 'string' && body.topic.trim() ? body.topic.trim().slice(0, 60) : 'Arrays & hashing';
  try {
    const problem = await generateProblem(c.env, {
      kind: body.kind === 'sql' ? 'sql' : 'function',
      topic,
      difficulty,
      focus: typeof body.focus === 'string' ? body.focus.slice(0, 300) : undefined,
      avoid: Array.isArray(body.avoid) ? body.avoid.map(String).slice(0, 200) : undefined,
      previousFailure: typeof body.previousFailure === 'string' ? body.previousFailure.slice(0, 2000) : undefined,
    });
    return c.json(problem);
  } catch (err) {
    return c.json({ error: errorText(err) }, 502);
  }
});

app.post('/api/practice/problems', async (c) => {
  try {
    await saveProblem(c.env.DB, c.get('user').id, await c.req.json());
    return c.json({ ok: true });
  } catch (err) {
    return c.json({ error: errorText(err) }, 400);
  }
});

app.delete('/api/practice/problems/:id', async (c) => {
  await deleteProblem(c.env.DB, c.get('user').id, c.req.param('id'));
  return c.json({ ok: true });
});

// Claude's review of one submitted attempt, saved with it.
app.post('/api/practice/attempts/:id/review', async (c) => {
  const userId = c.get('user').id;
  const attempt = await getAttemptCode(c.env.DB, userId, c.req.param('id'));
  if (!attempt) return c.json({ error: 'not found' }, 404);
  const body = await c.req.json<{ title?: string; prompt?: string; passed?: number; total?: number; failures?: unknown[] }>();
  try {
    const review = await reviewAttempt(c.env, {
      title: String(body.title ?? '').slice(0, 200),
      prompt: String(body.prompt ?? '').slice(0, 8000),
      language: attempt.language,
      code: attempt.code,
      passed: Number(body.passed) || 0,
      total: Number(body.total) || 0,
      failures: Array.isArray(body.failures) ? body.failures.slice(0, 3) : [],
    });
    await saveReview(c.env.DB, userId, c.req.param('id'), review);
    return c.json(review);
  } catch (err) {
    return c.json({ error: errorText(err) }, 502);
  }
});

// Interview prep: question sets per job and typed answers with feedback.
app.get('/api/interview/sets', async (c) => c.json(await listSets(c.env.DB, c.get('user').id)));

app.get('/api/interview/sets/:id', async (c) => {
  const userId = c.get('user').id;
  const set = await getSet(c.env.DB, userId, c.req.param('id'));
  if (!set) return c.json({ error: 'not found' }, 404);
  return c.json({ ...set, answers: await listAnswers(c.env.DB, userId, set.id) });
});

// Makes a set from a listing, a Personalize item, or a typed title/company/posting.
// For a listing that already has one, returns it unless redo is set.
app.post('/api/interview/sets', async (c) => {
  const user = c.get('user');
  const body = await c.req.json<{ listingId?: string; personalizationId?: number; title?: string; company?: string; description?: string; redo?: boolean }>();
  let job: { title: string; company: string; description: string };
  let listingId: string | null = null;
  if (body.listingId) {
    const existing = body.redo ? null : await setForListing(c.env.DB, user.id, body.listingId);
    if (existing) return c.json({ id: existing, existing: true });
    const row = await getListing(c.env.DB, user.id, body.listingId);
    if (!row) return c.json({ error: 'Listing not found' }, 404);
    listingId = row.id;
    job = { title: row.title ?? '', company: row.company ?? '', description: row.description ?? '' };
  } else if (body.personalizationId) {
    const row = await getPersonalization(c.env.DB, user.id, Number(body.personalizationId));
    if (!row) return c.json({ error: 'Not found' }, 404);
    job = { title: row.title, company: row.company ?? '', description: row.description ?? '' };
  } else {
    job = {
      title: String(body.title ?? '').trim().slice(0, 200),
      company: String(body.company ?? '').trim().slice(0, 200),
      description: String(body.description ?? '').trim().slice(0, 20000),
    };
    if (!job.title) return c.json({ error: 'Give at least a job title' }, 400);
  }
  try {
    const set = await generateQuestionSet(c.env, job, getDocumentSource(user), savedCriteria(user)?.titles ?? []);
    const id = await saveSet(c.env.DB, user.id, { ...job, listingId, set });
    return c.json({ id, existing: false });
  } catch (err) {
    return c.json({ error: errorText(err) }, 502);
  }
});

app.delete('/api/interview/sets/:id', async (c) => {
  await deleteSet(c.env.DB, c.get('user').id, c.req.param('id'));
  return c.json({ ok: true });
});

// Saving an answer is separate from asking for feedback, so a failed Claude call never loses it.
app.post('/api/interview/sets/:id/answers', async (c) => {
  const userId = c.get('user').id;
  const set = await getSet(c.env.DB, userId, c.req.param('id'));
  if (!set) return c.json({ error: 'not found' }, 404);
  const body = await c.req.json<{ questionId?: string; question?: string; answer?: string; mode?: string; seconds?: number }>();
  const answer = String(body.answer ?? '').trim();
  const question = String(body.question ?? '').trim();
  if (!answer || !question || !body.questionId) return c.json({ error: 'Missing question or answer' }, 400);
  const seconds = Number(body.seconds);
  return c.json(
    await saveAnswer(c.env.DB, userId, set.id, {
      questionId: String(body.questionId),
      question,
      answer,
      mode: body.mode === 'mock' ? 'mock' : 'practice',
      seconds: Number.isFinite(seconds) && seconds > 0 ? Math.round(seconds) : null,
    })
  );
});

app.post('/api/interview/answers/:id/feedback', async (c) => {
  const user = c.get('user');
  const answer = await getAnswer(c.env.DB, user.id, c.req.param('id'));
  if (!answer) return c.json({ error: 'not found' }, 404);
  const set = await getSet(c.env.DB, user.id, answer.setId);
  if (!set) return c.json({ error: 'not found' }, 404);
  // Follow-ups are stored as "<question id>-f"; they inherit the parent's category.
  const parent = set.set.questions.find((q) => q.id === answer.questionId.replace(/-f$/, ''));
  const isFollowUp = answer.questionId.endsWith('-f');
  try {
    const feedback = await answerFeedback(
      c.env,
      {
        job: { title: set.title, company: set.company, description: set.description },
        question: answer.question,
        points: isFollowUp ? [] : (parent?.points ?? []),
        category: parent?.category ?? 'technical',
        answer: answer.answer,
        seconds: answer.seconds,
      },
      getDocumentSource(user)
    );
    await saveFeedback(c.env.DB, user.id, answer.id, feedback);
    return c.json(feedback);
  } catch (err) {
    return c.json({ error: errorText(err) }, 502);
  }
});

app.delete('/api/interview/answers/:id', async (c) => {
  await deleteAnswer(c.env.DB, c.get('user').id, c.req.param('id'));
  return c.json({ ok: true });
});

// TWC work search log. Emails are parsed in the browser; only the finished rows come here.
app.get('/api/log', async (c) => {
  const userId = c.get('user').id;
  const [settings, activities, companies] = await Promise.all([
    getSettings(c.env.DB, userId),
    listActivities(c.env.DB, userId),
    listCompanies(c.env.DB, userId),
  ]);
  return c.json({ settings, activities, companies });
});

app.put('/api/log/settings', async (c) => {
  const settings = cleanSettings(await c.req.json());
  await saveSettings(c.env.DB, c.get('user').id, settings);
  return c.json(settings);
});

app.post('/api/log/activities', async (c) => {
  const body = await c.req.json<{ activities?: unknown[] }>();
  const rows = (body.activities ?? []).map(cleanActivity).filter((a): a is WorkActivity => !!a);
  if (rows.length > 2000) return c.json({ error: 'Too many rows in one request' }, 400);
  await upsertActivities(c.env.DB, c.get('user').id, rows);
  return c.json({ saved: rows.length });
});

app.delete('/api/log/activities/:id', async (c) => {
  await deleteActivity(c.env.DB, c.get('user').id, c.req.param('id'));
  return c.json({ ok: true });
});

app.put('/api/log/companies', async (c) => {
  const body = await c.req.json<{ companies?: unknown[] }>();
  const rows = (body.companies ?? []).map(cleanCompany).filter((x): x is WorkCompany => !!x);
  await upsertCompanies(c.env.DB, c.get('user').id, rows);
  return c.json({ saved: rows.length });
});

app.delete('/api/log/companies/:name', async (c) => {
  await deleteCompany(c.env.DB, c.get('user').id, c.req.param('name'));
  return c.json({ ok: true });
});

// Replaces the whole log with a JSON backup made on the Export tab.
app.post('/api/log/restore', async (c) => {
  const body = await c.req.json<{ settings?: unknown; activities?: unknown[]; companies?: unknown[] }>();
  if (!Array.isArray(body.activities)) return c.json({ error: 'That file is not a log backup' }, 400);
  await restoreLog(c.env.DB, c.get('user').id, {
    settings: cleanSettings(body.settings),
    activities: body.activities.map(cleanActivity).filter((a): a is WorkActivity => !!a),
    companies: (body.companies ?? []).map(cleanCompany).filter((x): x is WorkCompany => !!x),
  });
  return c.json({ ok: true });
});

app.get('/api/stats', async (c) => {
  const { results } = await c.env.DB
    .prepare('SELECT status, COUNT(*) as count FROM listings WHERE user_id = ? GROUP BY status')
    .bind(c.get('user').id)
    .all();
  return c.json(results);
});

// Every source with whether it's set up, for the Profile page.
app.get('/api/sources', (c) => c.json(sourceCatalog(c.env)));

app.get('/api/digest', async (c) => {
  const user = c.get('user');
  await rescoreListings(c.env.DB, user.id, getCriteria(user));
  const days = Math.min(Math.max(num(c.req.query('days')) ?? 7, 1), 30);
  return c.json(await getDigest(c.env.DB, user.id, days));
});

// Opens one posting to see whether it's still up.
app.post('/api/listings/:id/check', async (c) => {
  const user = c.get('user');
  const row = await getListing(c.env.DB, user.id, c.req.param('id'));
  if (!row) return c.json({ error: 'not found' }, 404);
  const status = await checkPosting(row.url, row.source);
  await setOpenStatus(c.env.DB, user.id, row.id, status);
  return c.json({ open_status: status ?? row.open_status ?? null, checked: status !== null });
});

app.post('/api/sync', async (c) => {
  const user = c.get('user');
  if (!savedCriteria(user)) return c.json({ error: 'Save your criteria on the Profile page first' }, 400);
  return c.json(await syncUser(c.env, user.id, getCriteria(user)));
});

// --- Personalization: a title and description entered by hand ---

app.get('/api/personalize', async (c) => c.json(await listPersonalizations(c.env.DB, c.get('user').id)));

app.post('/api/personalize', async (c) => {
  const { title, company, description } = await c.req.json<{ title?: string; company?: string; description?: string }>();
  if (!title?.trim() || !description?.trim()) return c.json({ error: 'Enter a title and a description' }, 400);
  const id = await createPersonalization(c.env.DB, c.get('user').id, {
    title: title.trim().slice(0, 200),
    company: company?.trim().slice(0, 200) || null,
    description: description.trim().slice(0, 30000),
  });
  return c.json({ id });
});

app.get('/api/personalize/:id', async (c) => {
  const row = await getPersonalization(c.env.DB, c.get('user').id, Number(c.req.param('id')));
  if (!row) return c.json({ error: 'not found' }, 404);
  const { tailored_doc, ...rest } = row;
  return c.json({ ...rest, document: tailored_doc ? JSON.parse(tailored_doc) : null });
});

app.delete('/api/personalize/:id', async (c) => {
  await deletePersonalization(c.env.DB, c.get('user').id, Number(c.req.param('id')));
  return c.json({ ok: true });
});

// --- Tailored document and letter, for a listing or a personalization ---

interface Target {
  title: string;
  company: string | null;
  description: string | null;
  poster_name?: string | null;
  tailored_doc: string | null;
  letter_body: string | null;
}

const NO_DOCUMENT = 'Add your profile document on the Profile page first';

function letterHeader(source: ProfileDocument) {
  return { name: source.name, contact: source.contact, fileName: source.letterFileName || `${source.name} Letter.pdf` };
}

function outputRoutes(prefix: string, table: OutputTable, load: (db: D1Database, userId: number, id: string) => Promise<Target | null>) {
  const key = (id: string) => (table === 'personalizations' ? Number(id) : id);

  // Tailored PDF content. Returns the saved one unless ?redo=1.
  app.post(`${prefix}/:id/document`, async (c) => {
    const user = c.get('user');
    const id = c.req.param('id');
    const row = await load(c.env.DB, user.id, id);
    if (!row) return c.json({ error: 'not found' }, 404);
    if (row.tailored_doc && c.req.query('redo') !== '1') return c.json(JSON.parse(row.tailored_doc));

    const source = getDocumentSource(user);
    if (!source) return c.json({ error: NO_DOCUMENT }, 400);
    try {
      const doc = await tailorDocument(c.env, source, row);
      await setTailoredDocument(c.env.DB, table, user.id, key(id), JSON.stringify(doc));
      return c.json(doc);
    } catch (err) {
      return c.json({ error: errorText(err) }, 502);
    }
  });

  // Letter with the header details the PDF needs. Returns the saved one unless ?redo=1.
  app.post(`${prefix}/:id/letter`, async (c) => {
    const user = c.get('user');
    const id = c.req.param('id');
    const row = await load(c.env.DB, user.id, id);
    if (!row) return c.json({ error: 'not found' }, 404);
    const source = getDocumentSource(user);
    if (!source) return c.json({ error: NO_DOCUMENT }, 400);
    const header = letterHeader(source);
    if (row.letter_body && c.req.query('redo') !== '1') return c.json({ ...header, body: row.letter_body });

    try {
      const body = await writeLetter(c.env, source, savedCriteria(user)?.outreach, { poster_name: null, ...row });
      await setLetter(c.env.DB, table, user.id, key(id), body);
      return c.json({ ...header, body });
    } catch (err) {
      return c.json({ error: errorText(err) }, 502);
    }
  });

  // Save manual edits to a letter.
  app.put(`${prefix}/:id/letter`, async (c) => {
    const body = await c.req.json<{ body: string }>();
    await setLetter(c.env.DB, table, c.get('user').id, key(c.req.param('id')), body.body ?? '');
    return c.json({ ok: true });
  });
}

outputRoutes('/api/listings', 'listings', (db, userId, id) => getListing(db, userId, id) as Promise<Target | null>);
outputRoutes('/api/personalize', 'personalizations', (db, userId, id) => getPersonalization(db, userId, Number(id)));

// Anything else falls through to the built frontend.
app.get('*', async (c) => await c.env.ASSETS.fetch(c.req.raw));

async function syncUser(env: Env, userId: number, criteria: ReturnType<typeof getCriteria>) {
  const startedAt = new Date().toISOString();
  const { listings, ok, failed, errors, boardResults } = await fetchAllSources(env, criteria);
  for (const listing of listings) {
    await upsertListing(env.DB, userId, listing, criteria);
  }
  await backfillDerived(env.DB);
  await rescoreListings(env.DB, userId, criteria);
  await markDuplicates(env.DB, userId);
  await closeMissingBoardPostings(env.DB, userId, boardResults);
  await closeExpired(env.DB, userId);
  const checked = await checkSome(env.DB, userId);
  await recordSyncRun(env.DB, userId, startedAt, new Date().toISOString(), ok, failed, listings.length);
  await markSynced(env.DB, userId);
  return { ok, failed, errors, processed: listings.length, checked };
}

/**
 * Scheduled sync, run hourly: the one account most overdue (synced more than
 * 4 hours ago). One account per run keeps each run under the outbound
 * request limit.
 */
async function syncDue(env: Env) {
  const u = await nextAccountToSync(env.DB);
  if (u) {
    try {
      await syncUser(env, u.id, getCriteria(u));
    } catch (err) {
      console.error(`sync for account ${u.id} failed:`, err);
    }
  }
  const pruned = await pruneStale(env.DB, 30);
  if (pruned) console.log(`pruned ${pruned} stale listings`);
}

export default {
  fetch: app.fetch,
  async scheduled(_event: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(syncDue(env));
  },
};

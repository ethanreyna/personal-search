import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api';
import { Spinner } from '../SearchActivity';

type Category = 'behavioral' | 'technical' | 'experience' | 'role' | 'motivation';

interface Question {
  id: string;
  category: Category;
  question: string;
  why: string;
  points: string[];
  drawOn: string;
}

interface SetSummary {
  id: string;
  listingId: string | null;
  title: string;
  company: string;
  createdAt: string;
  questions: number;
  answered: number;
  avgScore: number | null;
}

interface Feedback {
  score: number;
  headline: string;
  strengths: string[];
  gaps: string[];
  structure: string;
  outline: string[];
  followUp: string;
}

interface Answer {
  id: string;
  questionId: string;
  question: string;
  answer: string;
  mode: 'practice' | 'mock';
  seconds: number | null;
  feedback: Feedback | null;
  createdAt: string;
}

interface FullSet {
  id: string;
  listingId: string | null;
  title: string;
  company: string;
  description: string;
  createdAt: string;
  set: { summary: string; questions: Question[]; brushUp: Array<{ topic: string; why: string }>; toAsk: string[] };
  answers: Answer[];
}

const CATEGORY_LABEL: Record<Category, string> = {
  behavioral: 'Behavioral',
  technical: 'Technical',
  experience: 'Your experience',
  role: 'The role',
  motivation: 'Motivation',
};
const CATEGORY_ORDER: Category[] = ['behavioral', 'experience', 'technical', 'role', 'motivation'];

/** Query parameters after "#/practice/interview?". */
export function interviewParams(): URLSearchParams {
  const h = window.location.hash;
  const i = h.indexOf('?');
  return new URLSearchParams(i >= 0 ? h.slice(i + 1) : '');
}

const setHash = (params: Record<string, string>) => {
  const q = new URLSearchParams(params).toString();
  history.replaceState(null, '', `#/practice/interview${q ? `?${q}` : ''}`);
};

const clock = (secs: number) => {
  const s = Math.max(0, secs);
  return `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
};

/** Seconds since the first keystroke; null until then. */
function useTypingTimer() {
  const start = useRef<number | null>(null);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  return {
    seconds: start.current === null ? null : (now - start.current) / 1000,
    touch: () => {
      if (start.current === null) start.current = Date.now();
    },
    reset: () => {
      start.current = null;
    },
  };
}

function FeedbackPanel({ f, onFollowUp }: { f: Feedback; onFollowUp?: () => void }) {
  const tone = f.score >= 4 ? 'correct' : f.score === 3 ? 'partly' : 'incorrect';
  return (
    <div className={`review-panel ${tone}`}>
      <div className="results-head">
        <strong>
          {f.score}/5 · {f.headline}
        </strong>
      </div>
      {f.strengths.length > 0 && (
        <>
          <h4>Works</h4>
          <ul>
            {f.strengths.map((x, i) => (
              <li key={i}>{x}</li>
            ))}
          </ul>
        </>
      )}
      {f.gaps.length > 0 && (
        <>
          <h4>Missing or weak</h4>
          <ul>
            {f.gaps.map((x, i) => (
              <li key={i}>{x}</li>
            ))}
          </ul>
        </>
      )}
      {f.structure && (
        <p>
          <span className="muted">Structure: </span>
          {f.structure}
        </p>
      )}
      {f.outline.length > 0 && (
        <>
          <h4>A stronger version</h4>
          <ol>
            {f.outline.map((x, i) => (
              <li key={i}>{x}</li>
            ))}
          </ol>
        </>
      )}
      {f.followUp && (
        <p>
          <span className="muted">Likely follow-up: </span>
          {f.followUp}{' '}
          {onFollowUp && (
            <button className="mini" onClick={onFollowUp}>
              Answer it
            </button>
          )}
        </p>
      )}
    </div>
  );
}

async function submitAnswer(setId: string, body: { questionId: string; question: string; answer: string; mode: 'practice' | 'mock'; seconds: number | null }) {
  return api<Answer>(`/api/interview/sets/${setId}/answers`, { body });
}
const requestFeedback = (answerId: string) => api<Feedback>(`/api/interview/answers/${answerId}/feedback`, { method: 'POST' });

/** Answer box with a timer; saves, then asks for feedback. */
function AnswerBox({ setId, questionId, question, onSaved }: { setId: string; questionId: string; question: string; onSaved: (a: Answer) => void }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState<'saving' | 'feedback' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const timer = useTypingTimer();

  const submit = async () => {
    setError(null);
    setBusy('saving');
    try {
      const saved = await submitAnswer(setId, { questionId, question, answer: text, mode: 'practice', seconds: timer.seconds });
      onSaved(saved);
      setText('');
      timer.reset();
      setBusy('feedback');
      try {
        const feedback = await requestFeedback(saved.id);
        onSaved({ ...saved, feedback });
      } catch (err) {
        setError(`Answer saved, but feedback failed: ${err instanceof Error ? err.message : err}`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="answer-box">
      <textarea
        rows={7}
        placeholder="Type your answer the way you'd say it."
        value={text}
        onChange={(e) => {
          timer.touch();
          setText(e.target.value);
        }}
        disabled={!!busy}
      />
      <div className="row-edit">
        <button className="active" onClick={submit} disabled={!!busy || !text.trim()}>
          {busy ? (
            <>
              <Spinner /> {busy === 'saving' ? 'Saving…' : 'Getting feedback…'}
            </>
          ) : (
            'Submit for feedback'
          )}
        </button>
        {timer.seconds !== null && <span className={`muted small ${timer.seconds > 180 ? 'warn-text' : ''}`}>{clock(timer.seconds)}</span>}
        <span className="muted small">{text.trim() ? `${text.trim().split(/\s+/).length} words` : ''}</span>
      </div>
      {error && <p className="error small">{error}</p>}
    </div>
  );
}

function AnswerHistory({ answers, onFollowUp, onRetryFeedback }: { answers: Answer[]; onFollowUp?: (a: Answer) => void; onRetryFeedback: (a: Answer) => void }) {
  if (!answers.length) return null;
  return (
    <div className="answer-history">
      {answers.map((a) => (
        <details key={a.id} open={a === answers[0]}>
          <summary className="muted small">
            {new Date(a.createdAt).toLocaleString()}
            {a.mode === 'mock' && ' · mock'}
            {a.seconds ? ` · ${clock(a.seconds)}` : ''}
            {a.feedback ? ` · ${a.feedback.score}/5` : ''}
          </summary>
          <blockquote className="answer-text">{a.answer}</blockquote>
          {a.feedback ? (
            <FeedbackPanel f={a.feedback} onFollowUp={onFollowUp && !a.questionId.endsWith('-f') ? () => onFollowUp(a) : undefined} />
          ) : (
            <button className="mini" onClick={() => onRetryFeedback(a)}>
              Get feedback
            </button>
          )}
        </details>
      ))}
    </div>
  );
}

function QuestionCard({ setId, q, answers, onAnswer }: { setId: string; q: Question; answers: Answer[]; onAnswer: (a: Answer) => void }) {
  const [open, setOpen] = useState(false);
  const [guide, setGuide] = useState(false);
  const [followUp, setFollowUp] = useState<string | null>(null);
  const mine = answers.filter((a) => a.questionId === q.id);
  const follow = answers.filter((a) => a.questionId === `${q.id}-f`);
  const best = Math.max(0, ...mine.map((a) => a.feedback?.score ?? 0));
  const retry = async (a: Answer) => {
    try {
      onAnswer({ ...a, feedback: await requestFeedback(a.id) });
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Feedback failed');
    }
  };

  return (
    <li className={`question-card ${open ? 'open' : ''}`}>
      <button className="question-head" onClick={() => setOpen(!open)}>
        <span>{q.question}</span>
        <span className="muted small">{best ? `best ${best}/5` : mine.length ? 'answered' : ''}</span>
      </button>
      {open && (
        <div className="question-body">
          {!guide ? (
            <button className="mini" onClick={() => setGuide(true)}>
              Show what they're looking for
            </button>
          ) : (
            <div className="guide small">
              <p>
                <span className="muted">Why they ask: </span>
                {q.why}
              </p>
              <ul>
                {q.points.map((p, i) => (
                  <li key={i}>{p}</li>
                ))}
              </ul>
              {q.drawOn && (
                <p>
                  <span className="muted">Draw on: </span>
                  {q.drawOn}
                </p>
              )}
            </div>
          )}
          <AnswerBox setId={setId} questionId={q.id} question={q.question} onSaved={onAnswer} />
          <AnswerHistory answers={mine} onFollowUp={(a) => setFollowUp(a.feedback?.followUp ?? null)} onRetryFeedback={retry} />
          {(followUp || follow.length > 0) && (
            <div className="follow-up">
              <h4>Follow-up</h4>
              {followUp && (
                <>
                  <p>{followUp}</p>
                  <AnswerBox setId={setId} questionId={`${q.id}-f`} question={followUp} onSaved={onAnswer} />
                </>
              )}
              {follow.map((a) => (
                <div key={a.id}>
                  <p className="muted small">{a.question}</p>
                  <AnswerHistory answers={[a]} onRetryFeedback={retry} />
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </li>
  );
}

/** One question at a time, guidance hidden, feedback collected in the background and shown at the end. */
function MockInterview({ s, onDone }: { s: FullSet; onDone: () => void }) {
  const [count, setCount] = useState(5);
  const [queue, setQueue] = useState<Question[] | null>(null);
  const [index, setIndex] = useState(0);
  const [text, setText] = useState('');
  const [results, setResults] = useState<Record<string, { answer?: Answer; feedback?: Feedback; error?: string }>>({});
  const [started, setStarted] = useState(Date.now());
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const begin = () => {
    // A mix across categories: round-robin through them in a shuffled order.
    const by = new Map<Category, Question[]>();
    for (const q of [...s.set.questions].sort(() => Math.random() - 0.5)) by.set(q.category, [...(by.get(q.category) ?? []), q]);
    const picked: Question[] = [];
    while (picked.length < Math.min(count, s.set.questions.length)) {
      for (const c of CATEGORY_ORDER) {
        const q = by.get(c)?.shift();
        if (q && picked.length < count) picked.push(q);
      }
    }
    setQueue(picked);
    setIndex(0);
    setStarted(Date.now());
  };

  const next = async () => {
    if (!queue) return;
    const q = queue[index];
    const seconds = (Date.now() - started) / 1000;
    const answerText = text.trim();
    setText('');
    setIndex(index + 1);
    setStarted(Date.now());
    if (!answerText) return; // skipped
    try {
      const a = await submitAnswer(s.id, { questionId: q.id, question: q.question, answer: answerText, mode: 'mock', seconds });
      setResults((r) => ({ ...r, [q.id]: { answer: a } }));
      const feedback = await requestFeedback(a.id);
      setResults((r) => ({ ...r, [q.id]: { answer: a, feedback } }));
    } catch (err) {
      setResults((r) => ({ ...r, [q.id]: { ...r[q.id], error: err instanceof Error ? err.message : 'Failed' } }));
    }
  };

  if (!queue) {
    return (
      <div className="mock">
        <h3>Mock interview</h3>
        <p className="muted small">
          One question at a time, in a mix of kinds, with no guidance shown. Aim for about two minutes each. Feedback comes at the end. Leave an answer blank to skip it.
        </p>
        <div className="row-edit">
          <select value={count} onChange={(e) => setCount(Number(e.target.value))}>
            {[3, 5, 8, s.set.questions.length].filter((n, i, a) => n <= s.set.questions.length && a.indexOf(n) === i).map((n) => (
              <option key={n} value={n}>
                {n} questions
              </option>
            ))}
          </select>
          <button className="active" onClick={begin}>
            Start
          </button>
          <button onClick={onDone}>Cancel</button>
        </div>
      </div>
    );
  }

  if (index < queue.length) {
    const q = queue[index];
    const elapsed = (now - started) / 1000;
    return (
      <div className="mock">
        <div className="results-head">
          <span className="muted small">
            Question {index + 1} of {queue.length} · {CATEGORY_LABEL[q.category]}
          </span>
          <span className={`mock-clock ${elapsed > 180 ? 'warn-text' : ''}`}>{clock(elapsed)}</span>
        </div>
        <p className="mock-question">{q.question}</p>
        <textarea rows={10} value={text} onChange={(e) => setText(e.target.value)} autoFocus placeholder="Type your answer the way you'd say it." />
        <div className="row-edit">
          <button className="active" onClick={next}>
            {index + 1 === queue.length ? 'Finish' : 'Next question'}
          </button>
          <button onClick={() => setIndex(queue.length)}>End now</button>
        </div>
      </div>
    );
  }

  const done = queue.filter((q) => results[q.id]);
  const scores = done.map((q) => results[q.id].feedback?.score).filter((x): x is number => !!x);
  const pending = done.some((q) => !results[q.id].feedback && !results[q.id].error);
  return (
    <div className="mock">
      <div className="results-head">
        <h3>How it went</h3>
        <span className="muted small">
          {pending && (
            <>
              <Spinner /> Getting feedback…{' '}
            </>
          )}
          {scores.length > 0 && `Average ${(scores.reduce((a, b) => a + b, 0) / scores.length).toFixed(1)}/5`}
        </span>
      </div>
      {done.length === 0 && <p className="muted">No answers given.</p>}
      <ol className="mock-results">
        {done.map((q) => {
          const r = results[q.id];
          return (
            <li key={q.id}>
              <p>
                <strong>{q.question}</strong>
              </p>
              {r.answer && <blockquote className="answer-text">{r.answer.answer}</blockquote>}
              {r.feedback ? <FeedbackPanel f={r.feedback} /> : r.error ? <p className="error small">{r.error}</p> : <p className="muted small">Waiting for feedback…</p>}
            </li>
          );
        })}
      </ol>
      <div className="row-edit">
        <button onClick={() => setQueue(null)}>Another round</button>
        <button onClick={onDone}>Back to the questions</button>
      </div>
    </div>
  );
}

function SetView({ id, onDeleted, onChanged }: { id: string; onDeleted: () => void; onChanged: () => void }) {
  const [s, setS] = useState<FullSet | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mock, setMock] = useState(false);

  useEffect(() => {
    setS(null);
    setError(null);
    setMock(false);
    api<FullSet>(`/api/interview/sets/${id}`).then(setS, (e) => setError(e.message));
  }, [id]);

  const onAnswer = useCallback(
    (a: Answer) => {
      setS((cur) => (cur ? { ...cur, answers: [a, ...cur.answers.filter((x) => x.id !== a.id)] } : cur));
      onChanged();
    },
    [onChanged]
  );

  if (error) return <p className="error">{error}</p>;
  if (!s) return <p className="muted">Loading…</p>;

  const remove = async () => {
    if (!confirm(`Delete the questions for "${s.title}" and your answers?`)) return;
    await api(`/api/interview/sets/${s.id}`, { method: 'DELETE' });
    onDeleted();
  };

  return (
    <div className="interview-set">
      <div className="results-head">
        <div>
          <h2>{s.title}</h2>
          <p className="muted small">
            {s.company || 'Company not given'} · made {new Date(s.createdAt).toLocaleDateString()}
          </p>
        </div>
        <div className="row-edit">
          {!mock && (
            <button className="active" onClick={() => setMock(true)}>
              Mock interview
            </button>
          )}
          <button onClick={remove}>Delete</button>
        </div>
      </div>
      {mock ? (
        <MockInterview
          s={s}
          onDone={() => {
            setMock(false);
            api<FullSet>(`/api/interview/sets/${id}`).then(setS, () => undefined);
          }}
        />
      ) : (
        <>
          {s.set.summary && <p>{s.set.summary}</p>}
          {CATEGORY_ORDER.map((c) => {
            const qs = s.set.questions.filter((q) => q.category === c);
            if (!qs.length) return null;
            return (
              <section key={c}>
                <h3>{CATEGORY_LABEL[c]}</h3>
                <ul className="question-list">
                  {qs.map((q) => (
                    <QuestionCard key={q.id} setId={s.id} q={q} answers={s.answers} onAnswer={onAnswer} />
                  ))}
                </ul>
              </section>
            );
          })}
          {s.set.brushUp.length > 0 && (
            <section>
              <h3>Brush up on</h3>
              <ul>
                {s.set.brushUp.map((b, i) => (
                  <li key={i}>
                    <strong>{b.topic}</strong> <span className="muted">· {b.why}</span>
                  </li>
                ))}
              </ul>
              <p className="muted small">
                <a href="#/practice">Coding problems</a> cover many of these.
              </p>
            </section>
          )}
          {s.set.toAsk.length > 0 && (
            <section>
              <h3>Questions to ask them</h3>
              <ul>
                {s.set.toAsk.map((q, i) => (
                  <li key={i}>{q}</li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}

interface Pickable {
  id: string;
  title: string;
  company: string | null;
}

function NewSetPanel({ initial, onCreated }: { initial: { title: string; company: string }; onCreated: (id: string) => void }) {
  const [open, setOpen] = useState(!!initial.title);
  const [from, setFrom] = useState<'listing' | 'personalize' | 'typed'>(initial.title ? 'typed' : 'listing');
  const [listings, setListings] = useState<Pickable[] | null>(null);
  const [items, setItems] = useState<Pickable[] | null>(null);
  const [pick, setPick] = useState('');
  const [title, setTitle] = useState(initial.title);
  const [company, setCompany] = useState(initial.company);
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (from === 'listing' && !listings) api<Pickable[]>('/api/listings?status=applied&limit=200&includeDuplicates=1').then(setListings, () => setListings([]));
    if (from === 'personalize' && !items)
      api<Array<{ id: number; title: string; company: string | null }>>('/api/personalize').then((r) => setItems(r.map((x) => ({ ...x, id: String(x.id) }))), () => setItems([]));
  }, [open, from, listings, items]);

  const go = async () => {
    setError(null);
    setBusy(true);
    try {
      const body =
        from === 'listing' ? { listingId: pick } : from === 'personalize' ? { personalizationId: Number(pick) } : { title, company, description };
      const r = await api<{ id: string }>('/api/interview/sets', { body });
      setOpen(false);
      setPick('');
      setDescription('');
      onCreated(r.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed');
    } finally {
      setBusy(false);
    }
  };

  if (!open) {
    return (
      <button className="gen-open" onClick={() => setOpen(true)}>
        + Questions for a job
      </button>
    );
  }
  const options = from === 'listing' ? listings : items;
  return (
    <div className="gen-panel">
      <select value={from} onChange={(e) => (setFrom(e.target.value as typeof from), setPick(''))} disabled={busy}>
        <option value="listing">From a listing I applied to</option>
        <option value="personalize">From a Personalize item</option>
        <option value="typed">Type it in</option>
      </select>
      {from === 'typed' ? (
        <>
          <input placeholder="Job title" value={title} onChange={(e) => setTitle(e.target.value)} disabled={busy} />
          <input placeholder="Company (optional)" value={company} onChange={(e) => setCompany(e.target.value)} disabled={busy} />
          <textarea rows={5} placeholder="Paste the posting (optional, but questions are much better with it)" value={description} onChange={(e) => setDescription(e.target.value)} disabled={busy} />
        </>
      ) : options === null ? (
        <p className="muted small">Loading…</p>
      ) : options.length === 0 ? (
        <p className="muted small">{from === 'listing' ? 'No listings marked Applied yet.' : 'No Personalize items yet.'}</p>
      ) : (
        <select value={pick} onChange={(e) => setPick(e.target.value)} disabled={busy}>
          <option value="">Choose…</option>
          {options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.title}
              {o.company ? ` · ${o.company}` : ''}
            </option>
          ))}
        </select>
      )}
      <div className="row-edit">
        <button className="active" onClick={go} disabled={busy || (from === 'typed' ? !title.trim() : !pick)}>
          {busy ? (
            <>
              <Spinner /> Writing questions…
            </>
          ) : (
            'Write questions'
          )}
        </button>
        <button onClick={() => setOpen(false)} disabled={busy}>
          Cancel
        </button>
      </div>
      <p className="muted small">Claude reads the posting and your profile document. Takes about a minute.</p>
      {error && <p className="error small">{error}</p>}
    </div>
  );
}

export default function Interview() {
  const params = useMemo(interviewParams, []);
  const [sets, setSets] = useState<SetSummary[] | null>(null);
  const [selected, setSelected] = useState<string | null>(params.get('set'));
  const [making, setMaking] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [listingFailed, setListingFailed] = useState(false);

  const load = useCallback(() => {
    api<SetSummary[]>('/api/interview/sets').then(setSets, (e) => setError(e.message));
  }, []);
  useEffect(load, [load]);

  const open = useCallback((id: string) => {
    setSelected(id);
    setHash({ set: id });
    if (window.matchMedia('(max-width: 820px)').matches) setTimeout(() => document.getElementById('interview-main')?.scrollIntoView({ behavior: 'smooth' }), 50);
  }, []);

  // "Interview prep" on a listing lands here with ?listing=<id>.
  const listingId = params.get('listing');
  const requested = useRef(false);
  useEffect(() => {
    if (!listingId || requested.current) return;
    requested.current = true;
    setMaking('Writing interview questions for this listing…');
    api<{ id: string }>('/api/interview/sets', { body: { listingId } })
      .then((r) => {
        load();
        open(r.id);
      }, (e) => {
        setError(params.get('title') ? `${e.message}. Fill in the posting below instead.` : e.message);
        setListingFailed(true);
      })
      .finally(() => setMaking(null));
  }, [listingId, load, open, params]);

  useEffect(() => {
    if (!selected && sets?.length && !listingId) setSelected(sets[0].id);
  }, [sets, selected, listingId]);

  return (
    <div className="practice">
      <aside className="practice-list">
        <NewSetPanel
          key={listingFailed ? 'fallback' : 'new'}
          initial={!listingId || listingFailed ? { title: params.get('title') ?? '', company: params.get('company') ?? '' } : { title: '', company: '' }}
          onCreated={(id) => {
            load();
            open(id);
          }}
        />
        {sets === null ? (
          <p className="muted small">Loading…</p>
        ) : (
          <ul className="plain-list">
            {sets.map((s) => (
              <li key={s.id} className={s.id === selected ? 'selected' : ''}>
                <button className="link" onClick={() => open(s.id)}>
                  {s.title}
                  {s.company && <span className="muted"> · {s.company}</span>}
                </button>
                <span className="muted small" title="questions answered">
                  {s.answered}/{s.questions}
                  {s.avgScore != null && ` · ${s.avgScore}`}
                </span>
              </li>
            ))}
            {sets.length === 0 && <li className="muted small">No question sets yet. Make one for a job you've applied to.</li>}
          </ul>
        )}
      </aside>
      <div className="practice-problem" id="interview-main">
        {error && <p className="error">{error}</p>}
        {making ? (
          <p className="muted">
            <Spinner /> {making} This takes about a minute.
          </p>
        ) : selected ? (
          <SetView
            id={selected}
            onChanged={load}
            onDeleted={() => {
              setSelected(null);
              setHash({});
              load();
            }}
          />
        ) : (
          sets?.length === 0 && (
            <div className="empty-state">
              <h2>Interview prep</h2>
              <p>
                Pick a job you've applied to and Claude writes the questions its interviewers are likely to ask you, based on the posting and your profile document: behavioral,
                technical, deep-dives into your own experience, and why this company. Type answers and get specific feedback, or run a timed mock interview.
              </p>
            </div>
          )
        )}
      </div>
    </div>
  );
}

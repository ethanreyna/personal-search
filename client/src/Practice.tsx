import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from './api';
import { Spinner } from './SearchActivity';
import Editor from './practice/Editor';
import { PROBLEMS, TOPICS } from './practice/problems';
import { languagesFor, runCode, starterCode, warmPython } from './practice/run';
import { generateProblem, type GenerateStage } from './practice/generate';
import type { Difficulty, FunctionProblem, Language, Problem, RunOutcome, SqlProblem, SqlResult, TestResult } from './practice/types';
import { isSql } from './practice/types';
import { texasDate } from './worklog/weeks';

const Interview = lazy(() => import('./practice/Interview'));

const modeFromHash = () => (window.location.hash.startsWith('#/practice/interview') ? 'interview' : 'coding');

/** Coding problems, or interview questions for a job (#/practice/interview). */
export default function Practice() {
  const [mode, setMode] = useState(modeFromHash);
  useEffect(() => {
    const onHash = () => setMode(modeFromHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  return (
    <>
      <div className="tabs">
        <a className={`tab-link ${mode === 'coding' ? 'active' : ''}`} href="#/practice">
          Coding
        </a>
        <a className={`tab-link ${mode === 'interview' ? 'active' : ''}`} href="#/practice/interview">
          Interview questions
        </a>
      </div>
      {mode === 'coding' ? (
        <Coding />
      ) : (
        <Suspense fallback={<p>Loading…</p>}>
          <Interview />
        </Suspense>
      )}
    </>
  );
}

interface Attempt {
  id: string;
  problemId: string;
  language: Language;
  code: string;
  passed: boolean;
  testsPassed: number;
  testsTotal: number;
  ms: number | null;
  createdAt: string;
  review?: Review;
}

interface Review {
  verdict: 'correct' | 'partly' | 'incorrect';
  summary: string;
  timeComplexity: string;
  spaceComplexity: string;
  issues: Array<{ line: string; note: string }>;
  improvements: string[];
  nextHint: string;
}

/** Topics Claude can write problems for, beyond the built-in ones. */
const EXTRA_TOPICS = ['Heaps & priority queues', 'Intervals', 'Backtracking', 'Greedy', 'Matrices', 'Tries', 'Bit manipulation', 'Recursion'];

const VERDICT: Record<Review['verdict'], string> = { correct: 'Correct', partly: 'Partly right', incorrect: 'Not right yet' };

function ReviewPanel({ review }: { review: Review }) {
  return (
    <div className={`review-panel ${review.verdict}`}>
      <div className="results-head">
        <strong>{VERDICT[review.verdict] ?? review.verdict}</strong>
        <span className="muted small">
          Time {review.timeComplexity} · Space {review.spaceComplexity}
        </span>
      </div>
      <p>{review.summary}</p>
      {review.issues.length > 0 && (
        <>
          <h4>Issues</h4>
          <ul>
            {review.issues.map((i, k) => (
              <li key={k}>
                {i.line && <span className="muted">Line {i.line}: </span>}
                {i.note}
              </li>
            ))}
          </ul>
        </>
      )}
      {review.improvements.length > 0 && (
        <>
          <h4>To improve</h4>
          <ul>
            {review.improvements.map((x, k) => (
              <li key={k}>{x}</li>
            ))}
          </ul>
        </>
      )}
      {review.nextHint && (
        <p>
          <span className="muted">Hint: </span>
          {review.nextHint}
        </p>
      )}
    </div>
  );
}

/** What the reviewer is told about failing tests (at most three). */
function failuresFor(p: Problem, results: TestResult[]) {
  return results
    .filter((r) => !r.passed)
    .slice(0, 3)
    .map((r) => ({
      test: r.index + 1,
      ...(isSql(p) ? {} : { input: argsText(p, r.args) }),
      expected: r.expected,
      ...(r.error ? { error: r.error } : { got: r.actual }),
    }));
}

const STAGE_TEXT: Record<GenerateStage, string> = {
  writing: 'Claude is writing a problem…',
  checking: 'Running its reference solution against its tests…',
  retrying: 'That draft failed its own tests. Asking for another…',
  saving: 'Saving…',
};

function GeneratePanel({ titles, onCreated }: { titles: string[]; onCreated: (p: Problem) => void }) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<'function' | 'sql'>('function');
  const [topic, setTopic] = useState<string>(TOPICS[0]);
  const [difficulty, setDifficulty] = useState<Difficulty>('medium');
  const [focus, setFocus] = useState('');
  const [stage, setStage] = useState<GenerateStage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const topics = [...TOPICS.filter((t) => t !== 'SQL'), ...EXTRA_TOPICS];

  const go = async () => {
    setError(null);
    try {
      const p = await generateProblem({ kind, topic: kind === 'sql' ? 'SQL' : topic, difficulty, focus: focus.trim() || undefined, avoid: titles }, setStage);
      setFocus('');
      setOpen(false);
      onCreated(p);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Generation failed');
    } finally {
      setStage(null);
    }
  };

  if (!open) {
    return (
      <button className="gen-open" onClick={() => setOpen(true)}>
        + New problem with Claude
      </button>
    );
  }
  return (
    <div className="gen-panel">
      <div className="row-edit">
        <select value={kind} onChange={(e) => setKind(e.target.value as 'function' | 'sql')} disabled={!!stage}>
          <option value="function">Coding</option>
          <option value="sql">SQL</option>
        </select>
        <select value={difficulty} onChange={(e) => setDifficulty(e.target.value as Difficulty)} disabled={!!stage}>
          <option value="easy">Easy</option>
          <option value="medium">Medium</option>
          <option value="hard">Hard</option>
        </select>
      </div>
      {kind === 'function' && (
        <select value={topic} onChange={(e) => setTopic(e.target.value)} disabled={!!stage}>
          {topics.map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
      )}
      <input placeholder="Focus (optional), e.g. merging intervals" value={focus} onChange={(e) => setFocus(e.target.value)} disabled={!!stage} />
      <div className="row-edit">
        <button className="active" onClick={go} disabled={!!stage}>
          {stage ? (
            <>
              <Spinner /> Working…
            </>
          ) : (
            'Generate'
          )}
        </button>
        <button onClick={() => setOpen(false)} disabled={!!stage}>
          Cancel
        </button>
      </div>
      {stage && <p className="muted small">{STAGE_TEXT[stage]}</p>}
      {!stage && <p className="muted small">Uses your Claude API key. Takes about a minute. It's saved only if its own solution passes every test.</p>}
      {error && <p className="error small">{error}</p>}
    </div>
  );
}

const store = {
  get(k: string): string | null {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set(k: string, v: string) {
    try {
      localStorage.setItem(k, v);
    } catch {
      /* storage unavailable */
    }
  },
  remove(k: string) {
    try {
      localStorage.removeItem(k);
    } catch {
      /* storage unavailable */
    }
  },
};
const draftKey = (id: string, lang: Language) => `practice:code:${id}:${lang}`;

/** Days in a row, ending today or yesterday, with at least one submission. */
function streak(attempts: Attempt[]): number {
  const days = new Set(attempts.map((a) => texasDate(a.createdAt)));
  const d = new Date();
  if (!days.has(texasDate(d))) d.setDate(d.getDate() - 1);
  let n = 0;
  while (days.has(texasDate(d))) {
    n++;
    d.setDate(d.getDate() - 1);
  }
  return n;
}

/** Plain text with paragraphs, "- " bullets and `code`. */
function Prose({ text }: { text: string }) {
  const inline = (s: string) => s.split(/(`[^`]+`)/).map((part, i) => (part.startsWith('`') ? <code key={i}>{part.slice(1, -1)}</code> : part));
  return (
    <>
      {text.split(/\n\s*\n/).map((block, i) => {
        const lines = block.split('\n');
        if (lines.every((l) => l.startsWith('- '))) {
          return (
            <ul key={i}>
              {lines.map((l, j) => (
                <li key={j}>{inline(l.slice(2))}</li>
              ))}
            </ul>
          );
        }
        return <p key={i}>{inline(block)}</p>;
      })}
    </>
  );
}

const show = (v: unknown) => {
  if (v === undefined) return 'undefined';
  try {
    return JSON.stringify(v);
  } catch {
    return String(v);
  }
};

function argsText(p: FunctionProblem, args: unknown[]) {
  return p.params.map((x, i) => `${x.name} = ${show(args[i])}`).join(', ');
}

function ResultTable({ result, caption }: { result: SqlResult; caption?: string }) {
  return (
    <div className="sql-table-wrap">
      {caption && <div className="muted small">{caption}</div>}
      <table className="sql-table">
        <thead>
          <tr>
            {result.columns.map((c, i) => (
              <th key={i}>{c}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {result.rows.map((r, i) => (
            <tr key={i}>
              {r.map((v, j) => (
                <td key={j} className={v === null ? 'muted' : ''}>
                  {v === null ? 'NULL' : String(v)}
                </td>
              ))}
            </tr>
          ))}
          {result.rows.length === 0 && (
            <tr>
              <td colSpan={Math.max(1, result.columns.length)} className="muted">
                (no rows)
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

/** The tables and the first dataset, so the query can be written against real rows. */
function SqlExample({ p }: { p: SqlProblem }) {
  const data = p.tests.find((t) => !t.hidden)!;
  return (
    <div className="examples">
      {p.tables.map((t) => (
        <ResultTable
          key={t.name}
          caption={`${t.name} (${t.columns.map((c) => `${c.name} ${c.type}`).join(', ')})`}
          result={{ columns: t.columns.map((c) => c.name), rows: data.data[t.name] ?? [] }}
        />
      ))}
      <ResultTable caption={`Expected result${p.ordered ? ', in this order' : ' (any row order)'}`} result={data.expected} />
    </div>
  );
}

/** Input, expected and actual for one test, for either kind of problem. */
function TestDetail({ p, r }: { p: Problem; r: TestResult }) {
  if (isSql(p)) {
    return (
      <div className="sql-detail">
        <ResultTable caption="Expected" result={r.expected as SqlResult} />
        {r.error ? <pre className="error-box">{r.error}</pre> : r.actual ? <ResultTable caption="Your query returned" result={r.actual as SqlResult} /> : null}
      </div>
    );
  }
  return (
    <pre>
      <span className="muted">Input: </span>
      {argsText(p, r.args)}
      {'\n'}
      <span className="muted">Expected: </span>
      {show(r.expected)}
      {'\n'}
      <span className="muted">Got: </span>
      {r.error ? <span className="error">{r.error}</span> : show(r.actual)}
      {r.logs.length > 0 && (
        <>
          {'\n'}
          <span className="muted">Output:</span>
          {'\n'}
          {r.logs.join('\n')}
        </>
      )}
    </pre>
  );
}

function Coding() {
  const [attempts, setAttempts] = useState<Attempt[]>([]);
  const [topic, setTopic] = useState('');
  const [difficulty, setDifficulty] = useState('');
  const [status, setStatus] = useState('');
  const [query, setQuery] = useState('');
  const [generated, setGenerated] = useState<Problem[]>([]);
  const [selectedId, setSelectedId] = useState(() => store.get('practice:selected') ?? PROBLEMS[0].id);
  const all = useMemo(() => [...PROBLEMS, ...generated], [generated]);
  const problem = all.find((p) => p.id === selectedId) ?? PROBLEMS[0];
  const topics = useMemo(() => [...new Set([...TOPICS, ...generated.map((p) => p.topic)])], [generated]);

  useEffect(() => {
    api<Problem[]>('/api/practice/problems').then(setGenerated, () => undefined);
  }, []);

  const loadAttempts = useCallback(() => {
    api<Attempt[]>('/api/practice/attempts').then(setAttempts, () => undefined);
  }, []);
  useEffect(loadAttempts, [loadAttempts]);

  const state = useMemo(() => {
    const m = new Map<string, 'solved' | 'tried'>();
    for (const a of attempts) if (a.passed) m.set(a.problemId, 'solved');
    for (const a of attempts) if (!m.has(a.problemId)) m.set(a.problemId, 'tried');
    return m;
  }, [attempts]);

  const shown = all.filter(
    (p) =>
      (!topic || p.topic === topic) &&
      (!difficulty || p.difficulty === difficulty) &&
      (!status || (status === 'todo' ? !state.has(p.id) : state.get(p.id) === status)) &&
      (!query || p.title.toLowerCase().includes(query.toLowerCase()))
  );
  const solved = all.filter((p) => state.get(p.id) === 'solved').length;
  const days = streak(attempts);

  const pick = (id: string) => {
    setSelectedId(id);
    store.set('practice:selected', id);
    // On a phone the problem is below the list.
    if (window.matchMedia('(max-width: 820px)').matches) document.getElementById('practice-problem')?.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <div>
      <header>
        <div>
          <h1>Practice</h1>
          <p className="muted small">
            {solved} of {all.length} solved
            {days > 0 && <> · {days}-day streak</>} · code runs in your browser
          </p>
        </div>
      </header>
      <div className="practice">
        <aside className="practice-list">
          <GeneratePanel
            titles={all.map((p) => p.title)}
            onCreated={(p) => {
              setGenerated((g) => [...g, p]);
              pick(p.id);
            }}
          />
          <div className="practice-filters">
            <input placeholder="Search" value={query} onChange={(e) => setQuery(e.target.value)} />
            <select value={topic} onChange={(e) => setTopic(e.target.value)}>
              <option value="">All topics</option>
              {topics.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
            <select value={difficulty} onChange={(e) => setDifficulty(e.target.value)}>
              <option value="">Any difficulty</option>
              <option value="easy">Easy</option>
              <option value="medium">Medium</option>
              <option value="hard">Hard</option>
            </select>
            <select value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">Any status</option>
              <option value="todo">Not tried</option>
              <option value="tried">Tried, not solved</option>
              <option value="solved">Solved</option>
            </select>
          </div>
          <ul className="plain-list">
            {shown.map((p) => (
              <li key={p.id} className={p.id === problem.id ? 'selected' : ''}>
                <span className={`dot ${state.get(p.id) ?? ''}`} title={state.get(p.id) ?? 'not tried'} />
                <button className="link" onClick={() => pick(p.id)}>
                  {p.title}
                  {p.id.startsWith('gen-') && <span className="gen-tag"> ✦</span>}
                </button>
                <span className={`diff ${p.difficulty}`}>{p.difficulty}</span>
              </li>
            ))}
            {shown.length === 0 && <li className="muted small">No problems match.</li>}
          </ul>
        </aside>
        <ProblemView
          key={problem.id}
          problem={problem}
          solved={state.get(problem.id) === 'solved'}
          onSubmitted={loadAttempts}
          onDelete={
            problem.id.startsWith('gen-')
              ? async () => {
                  if (!confirm(`Delete "${problem.title}" and your attempts at it?`)) return;
                  await api(`/api/practice/problems/${encodeURIComponent(problem.id)}`, { method: 'DELETE' });
                  setGenerated((g) => g.filter((x) => x.id !== problem.id));
                  pick(PROBLEMS[0].id);
                  loadAttempts();
                }
              : undefined
          }
        />
      </div>
    </div>
  );
}

function ProblemView({
  problem,
  solved,
  onSubmitted,
  onDelete,
}: {
  problem: Problem;
  solved: boolean;
  onSubmitted: () => void;
  onDelete?: () => void;
}) {
  const langs = languagesFor(problem);
  const [language, setLanguage] = useState<Language>(() => {
    const saved = store.get('practice:language') as Language | null;
    return langs.some(([k]) => k === saved) ? saved! : langs[0][0];
  });
  const [code, setCode] = useState(() => store.get(draftKey(problem.id, language)) ?? starterCode(problem, language));
  const [running, setRunning] = useState<'run' | 'submit' | null>(null);
  const [outcome, setOutcome] = useState<(RunOutcome & { kind: 'run' | 'submit' }) | null>(null);
  const [live, setLive] = useState<TestResult[]>([]);
  const [hints, setHints] = useState(0);
  const [showSolution, setShowSolution] = useState(false);
  const [history, setHistory] = useState<Attempt[]>([]);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  // The attempt just submitted, so it can be reviewed with its test results.
  const [submitted, setSubmitted] = useState<{ id: string; results: TestResult[]; passed: number; total: number } | null>(null);
  const [reviewing, setReviewing] = useState<string | null>(null);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [openReview, setOpenReview] = useState<string | null>(null);

  // Start Python loading as soon as it's picked, not on the first run.
  useEffect(() => {
    if (language === 'python') warmPython();
  }, [language]);
  const codeRef = useRef(code);
  codeRef.current = code;

  const loadHistory = useCallback(() => {
    api<Attempt[]>(`/api/practice/attempts?problem=${encodeURIComponent(problem.id)}`).then(setHistory, () => undefined);
  }, [problem.id]);
  useEffect(loadHistory, [loadHistory]);

  const changeCode = (c: string) => {
    setCode(c);
    store.set(draftKey(problem.id, language), c);
  };

  const switchLanguage = (lang: Language) => {
    setLanguage(lang);
    if (lang !== 'sql') store.set('practice:language', lang);
    setCode(store.get(draftKey(problem.id, lang)) ?? starterCode(problem, lang));
    setOutcome(null);
  };

  const reset = () => {
    if (!confirm('Replace your code with the empty starter?')) return;
    store.remove(draftKey(problem.id, language));
    setCode(starterCode(problem, language));
    setOutcome(null);
  };

  const run = async (kind: 'run' | 'submit') => {
    if (running) return;
    setRunning(kind);
    setOutcome(null);
    setLive([]);
    setSaveError(null);
    setSubmitted(null);
    setReviewError(null);
    const source = codeRef.current;
    const out = await runCode(problem, source, language, kind === 'submit' ? 'all' : 'visible', {
      onResult: (r) => setLive((x) => [...x, r]),
      onStatus: setStatus,
    });
    setStatus(null);
    setOutcome({ ...out, kind });
    setRunning(null);
    if (kind === 'submit') {
      const total = problem.tests.length;
      const passed = out.results.filter((r) => r.passed).length;
      try {
        const saved = await api<Attempt>('/api/practice/attempts', {
          body: { problemId: problem.id, language, code: source, testsPassed: out.error && !out.results.length ? 0 : passed, testsTotal: total, ms: out.ms },
        });
        setSubmitted({ id: saved.id, results: out.results, passed: saved.testsPassed, total });
        onSubmitted();
        loadHistory();
      } catch (err) {
        setSaveError(err instanceof Error ? err.message : 'Could not save the attempt');
      }
    }
  };

  const review = async (attemptId: string, results: TestResult[], passed: number, total: number) => {
    setReviewing(attemptId);
    setReviewError(null);
    try {
      const r = await api<Review>(`/api/practice/attempts/${encodeURIComponent(attemptId)}/review`, {
        body: { title: problem.title, prompt: problem.prompt, passed, total, failures: failuresFor(problem, results) },
      });
      setHistory((h) => h.map((a) => (a.id === attemptId ? { ...a, review: r } : a)));
      setOpenReview(attemptId);
    } catch (err) {
      setReviewError(err instanceof Error ? err.message : 'Review failed');
    } finally {
      setReviewing(null);
    }
  };
  const submittedReview = submitted && history.find((a) => a.id === submitted.id)?.review;

  const results = outcome?.results ?? live;
  const expectedCount = outcome?.kind === 'submit' || running === 'submit' ? problem.tests.length : problem.tests.filter((t) => !t.hidden).length;
  const passedCount = results.filter((r) => r.passed).length;
  const allPassed = !!outcome && !outcome.error && passedCount === expectedCount;

  return (
    <section className="practice-problem panel" id="practice-problem">
      <div className="card-main">
        <h2>{problem.title}</h2>
        <span className="row-edit">
          {solved && <span className="chip good">Solved</span>}
          <span className={`diff ${problem.difficulty}`}>{problem.difficulty}</span>
          <span className="chip">{problem.topic}</span>
          {onDelete && (
            <>
              <span className="chip">Generated</span>
              <button className="mini" onClick={onDelete}>
                Delete
              </button>
            </>
          )}
        </span>
      </div>
      <div className="prose">
        <Prose text={problem.prompt} />
      </div>
      {isSql(problem) ? (
        <SqlExample p={problem} />
      ) : (
        <div className="examples">
          {problem.tests
            .filter((t) => !t.hidden)
            .slice(0, 2)
            .map((t, i) => (
              <pre key={i}>
                <span className="muted">Input: </span>
                {argsText(problem, t.args)}
                {'\n'}
                <span className="muted">Output: </span>
                {show(t.expected)}
              </pre>
            ))}
        </div>
      )}

      <div className="row-edit editor-bar">
        <select value={language} onChange={(e) => switchLanguage(e.target.value as Language)}>
          {langs.map(([k, label]) => (
            <option key={k} value={k}>
              {label}
            </option>
          ))}
        </select>
        <span className="spacer" />
        <button type="button" className="mini" onClick={reset}>
          Reset
        </button>
      </div>
      <Editor value={code} language={language} onChange={changeCode} onRun={() => run('run')} />

      <div className="actions">
        <button onClick={() => run('run')} disabled={!!running} title="Runs the example tests (Ctrl+Enter)">
          {running === 'run' ? (
            <>
              <Spinner /> Running…
            </>
          ) : (
            'Run examples'
          )}
        </button>
        <button className="active" onClick={() => run('submit')} disabled={!!running} title="Runs every test, including hidden ones, and saves the attempt">
          {running === 'submit' ? (
            <>
              <Spinner /> Submitting…
            </>
          ) : (
            'Submit'
          )}
        </button>
        <span className="spacer" />
        {hints < problem.hints.length && (
          <button className="mini" onClick={() => setHints((h) => h + 1)}>
            {hints ? 'Another hint' : 'Hint'}
          </button>
        )}
        <button
          className="mini"
          onClick={() => {
            if (showSolution || solved || confirm('Show the reference solution? Trying a bit longer usually sticks better.')) setShowSolution((s) => !s);
          }}
        >
          {showSolution ? 'Hide solution' : 'Solution'}
        </button>
      </div>

      {hints > 0 && (
        <ol className="hints small">
          {problem.hints.slice(0, hints).map((h, i) => (
            <li key={i}>{h}</li>
          ))}
        </ol>
      )}
      {showSolution && (
        <>
          {language === 'python' && <p className="muted small">The reference solution is in JavaScript; the approach carries over.</p>}
          <pre className="solution">{problem.solution}</pre>
        </>
      )}

      {(running || outcome) && (
        <div className={`results ${allPassed ? 'pass' : outcome ? 'fail' : ''}`}>
          <div className="results-head">
            <strong>
              {running
                ? status ?? `${results.length} of ${expectedCount} tests run…`
                : outcome?.error && !outcome.results.length
                  ? 'Didn\'t run'
                  : `${passedCount} of ${expectedCount} passed`}
            </strong>
            {outcome && <span className="muted small">{Math.round(outcome.ms)} ms{outcome.kind === 'submit' ? ' · saved to your history' : ''}</span>}
            {allPassed && outcome?.kind === 'run' && <span className="muted small">Examples pass. Submit to run the hidden tests too.</span>}
          </div>
          {outcome?.error && <pre className="error-box">{outcome.error}</pre>}
          {saveError && <p className="error small">{saveError}</p>}
          {submitted && !submittedReview && (
            <div className="row-edit">
              <button onClick={() => review(submitted.id, submitted.results, submitted.passed, submitted.total)} disabled={!!reviewing}>
                {reviewing === submitted.id ? (
                  <>
                    <Spinner /> Claude is reviewing…
                  </>
                ) : (
                  'Review my solution'
                )}
              </button>
              <span className="muted small">Complexity, issues, and a hint if it isn't right yet.</span>
            </div>
          )}
          {reviewError && <p className="error small">{reviewError}</p>}
          {submittedReview && <ReviewPanel review={submittedReview} />}
          <ul className="test-list">
            {results.map((r) => (
              <li key={r.index} className={r.passed ? 'pass' : 'fail'}>
                <details open={!r.passed}>
                  <summary>
                    {r.passed ? '✓' : '✕'} {isSql(problem) ? 'Dataset' : 'Test'} {r.index + 1}
                    {r.hidden && <span className="muted"> (hidden)</span>}
                    <span className="muted small"> · {r.ms < 1 ? '<1' : Math.round(r.ms)} ms</span>
                  </summary>
                  <TestDetail p={problem} r={r} />
                </details>
              </li>
            ))}
          </ul>
        </div>
      )}

      {history.length > 0 && (
        <details className="history">
          <summary className="small">Your attempts ({history.length})</summary>
          <ul className="plain-list small">
            {history.map((a) => (
              <li key={a.id}>
                <span className={a.passed ? 'ok-text' : 'error'}>{a.passed ? '✓' : '✕'}</span>
                <span>
                  {new Date(a.createdAt).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })} · {a.language} · {a.testsPassed}/
                  {a.testsTotal}
                </span>
                <span className="spacer" />
                {a.review ? (
                  <button className="mini" onClick={() => setOpenReview(openReview === a.id ? null : a.id)}>
                    {openReview === a.id ? 'Hide review' : 'Review'}
                  </button>
                ) : (
                  <button className="mini" disabled={!!reviewing} onClick={() => review(a.id, [], a.testsPassed, a.testsTotal)}>
                    {reviewing === a.id ? 'Reviewing…' : 'Get review'}
                  </button>
                )}
                <button
                  className="mini"
                  onClick={() => {
                    if (a.language !== language) switchLanguage(a.language);
                    changeCode(a.code);
                  }}
                >
                  Load
                </button>
                {openReview === a.id && a.review && (
                  <div className="history-review">
                    <ReviewPanel review={a.review} />
                  </div>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

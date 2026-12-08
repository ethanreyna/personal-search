// Runs Python with Pyodide (CPython compiled to WebAssembly), loaded from the
// CDN on first use and kept warm between runs. The page terminates this
// worker if a run takes too long, and a fresh one loads next time.
import type { FunctionProblem, TestCase } from './types';

const PYODIDE_URL = 'https://cdn.jsdelivr.net/pyodide/v0.27.2/full/';

export type PythonMessage =
  | { type: 'load' }
  | {
      type: 'run';
      code: string;
      fnNames: string[];
      problem: Pick<FunctionProblem, 'params' | 'returns'>;
      tests: Array<TestCase & { index: number }>;
    };

// Helpers available to every solution, plus the harness that converts values and captures print().
const HARNESS = String.raw`
import json, sys, io, time, traceback

class ListNode:
    def __init__(self, val=0, next=None):
        self.val = val
        self.next = next
    def __repr__(self):
        return f"ListNode({self.val})"

class TreeNode:
    def __init__(self, val=0, left=None, right=None):
        self.val = val
        self.left = left
        self.right = right
    def __repr__(self):
        return f"TreeNode({self.val})"

def _to_list(values):
    head = None
    for v in reversed(values):
        head = ListNode(v, head)
    return head

def _from_list(head):
    out = []
    while head is not None and len(out) < 10000:
        out.append(head.val)
        head = head.next
    return out

def _to_tree(values):
    if not values or values[0] is None:
        return None
    root = TreeNode(values[0])
    queue = [root]
    i = 1
    while queue and i < len(values):
        node = queue.pop(0)
        if i < len(values) and values[i] is not None:
            node.left = TreeNode(values[i])
            queue.append(node.left)
        i += 1
        if i < len(values) and values[i] is not None:
            node.right = TreeNode(values[i])
            queue.append(node.right)
        i += 1
    return root

def _from_tree(root):
    out, queue = [], [root]
    while queue and len(out) < 10000:
        node = queue.pop(0)
        out.append(None if node is None else node.val)
        if node is not None:
            queue.append(node.left)
            queue.append(node.right)
    while out and out[-1] is None:
        out.pop()
    return out

def _convert_in(value, kind):
    if kind == "list":
        return _to_list(value)
    if kind == "tree":
        return _to_tree(value)
    return value

def _convert_out(value, kind):
    if kind == "list":
        return _from_list(value)
    if kind == "tree":
        return _from_tree(value)
    return value

def _default(o):
    if isinstance(o, (set, frozenset, tuple)):
        return list(o)
    return repr(o)

def _error_text(e):
    line = None
    for frame in traceback.extract_tb(e.__traceback__):
        if frame.filename == "<solution>":
            line = frame.lineno
    where = f" (line {line})" if line else ""
    return f"{type(e).__name__}{where}: {e}"

_solution = None

def _load(code, names_json):
    global _solution
    scope = {"ListNode": ListNode, "TreeNode": TreeNode, "__name__": "solution"}
    try:
        exec(compile(code, "<solution>", "exec"), scope)
    except SyntaxError as e:
        return f"SyntaxError (line {e.lineno}): {e.msg}"
    except Exception as e:
        return _error_text(e)
    names = json.loads(names_json)
    for name in names:
        if callable(scope.get(name)):
            _solution = scope[name]
            return None
    return f"Define a function named {names[0]}."

def _run_one(args_json, kinds_json, returns):
    args = json.loads(args_json)
    kinds = json.loads(kinds_json)
    converted = [_convert_in(a, kinds[i] if i < len(kinds) else "object") for i, a in enumerate(args)]
    out = io.StringIO()
    old = sys.stdout
    sys.stdout = out
    started = time.perf_counter()
    try:
        value = _convert_out(_solution(*converted), returns)
        result = {"actual": json.loads(json.dumps(value, default=_default))}
    except Exception as e:
        result = {"error": _error_text(e)}
    finally:
        sys.stdout = old
    result["ms"] = (time.perf_counter() - started) * 1000
    result["logs"] = out.getvalue().splitlines()[:50]
    return json.dumps(result)
`;

type Pyodide = { runPython(code: string): unknown; globals: { get(name: string): (...args: unknown[]) => unknown } };

const ctx = self as unknown as { postMessage(m: unknown): void; onmessage: ((e: MessageEvent<PythonMessage>) => void) | null };
let ready: Promise<Pyodide> | null = null;

function load(): Promise<Pyodide> {
  ready ??= (async () => {
    const mod = await import(/* @vite-ignore */ `${PYODIDE_URL}pyodide.mjs`);
    const py: Pyodide = await mod.loadPyodide({ indexURL: PYODIDE_URL });
    py.runPython(HARNESS);
    return py;
  })();
  return ready;
}

ctx.onmessage = async (e) => {
  const m = e.data;
  let py: Pyodide;
  try {
    py = await load();
  } catch (err) {
    ready = null;
    ctx.postMessage({ type: 'error', error: `Couldn't load Python: ${err instanceof Error ? err.message : String(err)}` });
    return;
  }
  if (m.type === 'load') {
    ctx.postMessage({ type: 'ready' });
    return;
  }
  ctx.postMessage({ type: 'started' });
  const loadErr = py.globals.get('_load')(m.code, JSON.stringify(m.fnNames)) as string | undefined;
  if (loadErr) {
    ctx.postMessage({ type: 'error', error: loadErr });
    return;
  }
  const runOne = py.globals.get('_run_one');
  const kinds = JSON.stringify(m.problem.params.map((p) => p.type));
  for (const t of m.tests) {
    const raw = JSON.parse(runOne(JSON.stringify(t.args), kinds, m.problem.returns) as string);
    ctx.postMessage({ type: 'raw', test: t, raw });
  }
  ctx.postMessage({ type: 'done' });
};

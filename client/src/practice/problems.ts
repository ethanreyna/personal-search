// The built-in problem set. Every reference solution is run against its own
// tests in problems.test.ts, so a broken problem fails the build's tests.
import type { FunctionProblem, Problem } from './types';
import { SQL_PROBLEMS } from './sqlProblems';

export const TOPICS = [
  'Arrays & hashing',
  'Two pointers',
  'Sliding window',
  'Stack',
  'Binary search',
  'Linked lists',
  'Trees',
  'Graphs',
  'Dynamic programming',
  'Strings',
  'Practical JS',
  'SQL',
] as const;

export const FUNCTION_PROBLEMS: FunctionProblem[] = [
  // Arrays & hashing
  {
    id: 'pair-with-sum',
    title: 'Pair with a target sum',
    topic: 'Arrays & hashing',
    difficulty: 'easy',
    prompt:
      'Given an array of integers `nums` and an integer `target`, return the indices of the two numbers that add up to `target`, smaller index first.\n\nExactly one pair adds up to the target, and the same element can\'t be used twice.',
    fn: 'pairWithSum',
    params: [
      { name: 'nums', type: 'number[]' },
      { name: 'target', type: 'number' },
    ],
    returns: 'number[]',
    tests: [
      { args: [[4, 9, 13, 2], 11], expected: [1, 3] },
      { args: [[5, 5], 10], expected: [0, 1] },
      { args: [[-3, 8, 1, 14], 11], expected: [0, 3] },
      { args: [[1, 6, 2, 7, 3], 10], expected: [3, 4], hidden: true },
      { args: [[0, -1, 2, -3, 1], -2], expected: [3, 4], hidden: true },
    ],
    hints: ['For each number, what other number would you need?', 'A map from value to index lets you check that in one step.'],
    solution: `function pairWithSum(nums, target) {
  const seen = new Map();
  for (let i = 0; i < nums.length; i++) {
    const need = target - nums[i];
    if (seen.has(need)) return [seen.get(need), i];
    seen.set(nums[i], i);
  }
  return [];
}`,
  },
  {
    id: 'has-repeat',
    title: 'Any repeats?',
    topic: 'Arrays & hashing',
    difficulty: 'easy',
    prompt: 'Return `true` if any value appears more than once in `nums`, otherwise `false`.',
    fn: 'hasRepeat',
    params: [{ name: 'nums', type: 'number[]' }],
    returns: 'boolean',
    tests: [
      { args: [[3, 1, 4, 1]], expected: true },
      { args: [[2, 7, 1, 8]], expected: false },
      { args: [[]], expected: false },
      { args: [[0, 0]], expected: true, hidden: true },
      { args: [[-5, 5, -5]], expected: true, hidden: true },
    ],
    hints: ['A Set remembers what you have already seen.'],
    solution: `function hasRepeat(nums) {
  return new Set(nums).size !== nums.length;
}`,
  },
  {
    id: 'group-anagrams',
    title: 'Group anagrams',
    topic: 'Arrays & hashing',
    difficulty: 'medium',
    prompt:
      'Group the words that are anagrams of each other (same letters, any order). Return the groups in any order, with the words in each group in any order.',
    fn: 'groupAnagrams',
    params: [{ name: 'words', type: 'string[]' }],
    returns: 'string[][]',
    compare: 'groups',
    tests: [
      { args: [['listen', 'silent', 'stone', 'tones', 'enlist', 'apple']], expected: [['listen', 'silent', 'enlist'], ['stone', 'tones'], ['apple']] },
      { args: [['']], expected: [['']] },
      { args: [['ab', 'ba', 'abc']], expected: [['ab', 'ba'], ['abc']] },
      { args: [['aab', 'aba', 'baa', 'abb']], expected: [['aab', 'aba', 'baa'], ['abb']], hidden: true },
    ],
    hints: ['Two words are anagrams when their sorted letters match.', 'Use that sorted form as a map key.'],
    solution: `function groupAnagrams(words) {
  const groups = new Map();
  for (const w of words) {
    const k = [...w].sort().join('');
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(w);
  }
  return [...groups.values()];
}`,
  },
  {
    id: 'most-frequent-k',
    title: 'K most frequent',
    topic: 'Arrays & hashing',
    difficulty: 'medium',
    prompt: 'Return the `k` values that appear most often in `nums`, in any order. The answer is unique.',
    fn: 'mostFrequent',
    params: [
      { name: 'nums', type: 'number[]' },
      { name: 'k', type: 'number' },
    ],
    returns: 'number[]',
    compare: 'unordered',
    tests: [
      { args: [[4, 4, 4, 6, 6, 9], 2], expected: [4, 6] },
      { args: [[7], 1], expected: [7] },
      { args: [[1, 2, 2, 3, 3, 3], 1], expected: [3] },
      { args: [[5, -1, -1, 5, 8, -1, 2], 2], expected: [-1, 5], hidden: true },
    ],
    hints: ['Count first.', 'Bucket the values by count: an array where index = count.'],
    solution: `function mostFrequent(nums, k) {
  const counts = new Map();
  for (const n of nums) counts.set(n, (counts.get(n) || 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, k).map(([n]) => n);
}`,
  },
  {
    id: 'product-of-others',
    title: 'Product of everything else',
    topic: 'Arrays & hashing',
    difficulty: 'medium',
    prompt:
      'Return an array where each position holds the product of every other element of `nums`.\n\nDo it without division, in O(n) time.',
    fn: 'productOfOthers',
    params: [{ name: 'nums', type: 'number[]' }],
    returns: 'number[]',
    tests: [
      { args: [[2, 3, 4]], expected: [12, 8, 6] },
      { args: [[1, 2, 3, 4]], expected: [24, 12, 8, 6] },
      { args: [[5, 0, 2]], expected: [0, 10, 0] },
      { args: [[-1, 2, -3, 4]], expected: [-24, 12, -8, 6], hidden: true },
      { args: [[0, 0, 3]], expected: [0, 0, 0], hidden: true },
    ],
    hints: ['Each answer is (product of everything to the left) × (product of everything to the right).', 'Make one pass left to right and one right to left.'],
    solution: `function productOfOthers(nums) {
  const out = new Array(nums.length).fill(1);
  let left = 1;
  for (let i = 0; i < nums.length; i++) { out[i] = left; left *= nums[i]; }
  let right = 1;
  for (let i = nums.length - 1; i >= 0; i--) { out[i] *= right; right *= nums[i]; }
  return out.map((x) => (x === 0 ? 0 : x));
}`,
  },
  {
    id: 'longest-run',
    title: 'Longest run of consecutive numbers',
    topic: 'Arrays & hashing',
    difficulty: 'medium',
    prompt: 'Given an unsorted array, return the length of the longest set of consecutive integers it contains (like 4, 5, 6, 7). Aim for O(n).',
    fn: 'longestRun',
    params: [{ name: 'nums', type: 'number[]' }],
    returns: 'number',
    tests: [
      { args: [[10, 4, 20, 1, 3, 2]], expected: 4 },
      { args: [[]], expected: 0 },
      { args: [[7, 7, 8]], expected: 2 },
      { args: [[0, -1, 5, 6, 7, 8, -2]], expected: 4, hidden: true },
    ],
    hints: ['Put everything in a Set.', 'Only start counting from a number whose predecessor is missing.'],
    solution: `function longestRun(nums) {
  const set = new Set(nums);
  let best = 0;
  for (const n of set) {
    if (set.has(n - 1)) continue;
    let len = 1;
    while (set.has(n + len)) len++;
    best = Math.max(best, len);
  }
  return best;
}`,
  },

  // Two pointers
  {
    id: 'phrase-palindrome',
    title: 'Palindrome phrase',
    topic: 'Two pointers',
    difficulty: 'easy',
    prompt: 'Return `true` if `s` reads the same forwards and backwards when you ignore case and anything that isn\'t a letter or digit.',
    fn: 'isPalindromePhrase',
    params: [{ name: 's', type: 'string' }],
    returns: 'boolean',
    tests: [
      { args: ['Never odd or even.'], expected: true },
      { args: ['Rice, not ice'], expected: false },
      { args: [''], expected: true },
      { args: ['No lemon, no melon'], expected: true, hidden: true },
      { args: ['0P'], expected: false, hidden: true },
    ],
    hints: ['Walk one pointer from each end, skipping characters that don\'t count.'],
    solution: `function isPalindromePhrase(s) {
  const t = s.toLowerCase().replace(/[^a-z0-9]/g, '');
  let i = 0, j = t.length - 1;
  while (i < j) if (t[i++] !== t[j--]) return false;
  return true;
}`,
  },
  {
    id: 'merge-sorted',
    title: 'Merge two sorted arrays',
    topic: 'Two pointers',
    difficulty: 'easy',
    prompt: 'Both arrays are sorted ascending. Return one sorted array with every element of both, without calling `sort`.',
    fn: 'mergeSorted',
    params: [
      { name: 'a', type: 'number[]' },
      { name: 'b', type: 'number[]' },
    ],
    returns: 'number[]',
    tests: [
      { args: [[1, 4, 9], [2, 3, 10]], expected: [1, 2, 3, 4, 9, 10] },
      { args: [[], [5]], expected: [5] },
      { args: [[1, 1], [1]], expected: [1, 1, 1] },
      { args: [[-5, 0, 5], [-10, 10]], expected: [-10, -5, 0, 5, 10], hidden: true },
    ],
    hints: ['Keep an index into each array and take the smaller front element each time.'],
    solution: `function mergeSorted(a, b) {
  const out = [];
  let i = 0, j = 0;
  while (i < a.length || j < b.length) {
    if (j >= b.length || (i < a.length && a[i] <= b[j])) out.push(a[i++]);
    else out.push(b[j++]);
  }
  return out;
}`,
  },
  {
    id: 'biggest-tank',
    title: 'Biggest water tank',
    topic: 'Two pointers',
    difficulty: 'medium',
    prompt:
      '`heights[i]` is the height of a wall at position `i`. Pick two walls; the water they hold is the distance between them times the shorter wall. Return the most water any pair can hold.',
    fn: 'biggestTank',
    params: [{ name: 'heights', type: 'number[]' }],
    returns: 'number',
    tests: [
      { args: [[1, 8, 6, 2, 5, 4, 8, 3, 7]], expected: 49 },
      { args: [[1, 1]], expected: 1 },
      { args: [[4, 3, 2, 1, 4]], expected: 16 },
      { args: [[2, 9, 1, 1, 1, 1, 9, 2]], expected: 45, hidden: true },
    ],
    hints: ['Start with the widest pair.', 'Moving the taller wall inward can never help. Move the shorter one.'],
    solution: `function biggestTank(heights) {
  let i = 0, j = heights.length - 1, best = 0;
  while (i < j) {
    best = Math.max(best, (j - i) * Math.min(heights[i], heights[j]));
    if (heights[i] < heights[j]) i++; else j--;
  }
  return best;
}`,
  },
  {
    id: 'zero-triples',
    title: 'Triples that sum to zero',
    topic: 'Two pointers',
    difficulty: 'medium',
    prompt: 'Return every distinct triple of values from `nums` that adds up to 0. Each triple and the list can be in any order, but no triple may repeat.',
    fn: 'zeroTriples',
    params: [{ name: 'nums', type: 'number[]' }],
    returns: 'number[][]',
    compare: 'groups',
    tests: [
      { args: [[-1, 0, 1, 2, -1, -4]], expected: [[-1, -1, 2], [-1, 0, 1]] },
      { args: [[0, 0, 0, 0]], expected: [[0, 0, 0]] },
      { args: [[1, 2, 3]], expected: [] },
      { args: [[-2, 0, 1, 1, 2]], expected: [[-2, 0, 2], [-2, 1, 1]], hidden: true },
    ],
    hints: ['Sort first.', 'Fix one number, then use two pointers on the rest. Skip equal neighbours to avoid repeats.'],
    solution: `function zeroTriples(nums) {
  const a = [...nums].sort((x, y) => x - y), out = [];
  for (let i = 0; i < a.length - 2; i++) {
    if (i > 0 && a[i] === a[i - 1]) continue;
    let l = i + 1, r = a.length - 1;
    while (l < r) {
      const s = a[i] + a[l] + a[r];
      if (s < 0) l++;
      else if (s > 0) r--;
      else {
        out.push([a[i], a[l], a[r]]);
        while (l < r && a[l] === a[l + 1]) l++;
        while (l < r && a[r] === a[r - 1]) r--;
        l++; r--;
      }
    }
  }
  return out;
}`,
  },

  // Sliding window
  {
    id: 'best-trade',
    title: 'Best single trade',
    topic: 'Sliding window',
    difficulty: 'easy',
    prompt: '`prices[i]` is a price on day `i`. Buy once, then sell on a later day. Return the largest profit, or 0 if no trade makes money.',
    fn: 'bestTrade',
    params: [{ name: 'prices', type: 'number[]' }],
    returns: 'number',
    tests: [
      { args: [[7, 1, 5, 3, 6, 4]], expected: 5 },
      { args: [[9, 7, 4, 1]], expected: 0 },
      { args: [[2, 4, 1, 7]], expected: 6 },
      { args: [[3]], expected: 0, hidden: true },
    ],
    hints: ['Track the cheapest price so far.'],
    solution: `function bestTrade(prices) {
  let low = Infinity, best = 0;
  for (const p of prices) { low = Math.min(low, p); best = Math.max(best, p - low); }
  return best;
}`,
  },
  {
    id: 'longest-unique',
    title: 'Longest stretch without repeats',
    topic: 'Sliding window',
    difficulty: 'medium',
    prompt: 'Return the length of the longest substring of `s` with no repeated characters.',
    fn: 'longestUnique',
    params: [{ name: 's', type: 'string' }],
    returns: 'number',
    tests: [
      { args: ['abcabcbb'], expected: 3 },
      { args: ['bbbb'], expected: 1 },
      { args: [''], expected: 0 },
      { args: ['pwwkew'], expected: 3, hidden: true },
      { args: ['dvdf'], expected: 3, hidden: true },
    ],
    hints: ['Grow a window to the right; when a character repeats, move the left edge past its last position.'],
    solution: `function longestUnique(s) {
  const last = new Map();
  let start = 0, best = 0;
  for (let i = 0; i < s.length; i++) {
    if (last.has(s[i]) && last.get(s[i]) >= start) start = last.get(s[i]) + 1;
    last.set(s[i], i);
    best = Math.max(best, i - start + 1);
  }
  return best;
}`,
  },
  {
    id: 'shortest-reaching',
    title: 'Shortest stretch reaching a total',
    topic: 'Sliding window',
    difficulty: 'medium',
    prompt: 'All of `nums` are positive. Return the length of the shortest contiguous stretch whose sum is at least `target`, or 0 if there is none.',
    fn: 'shortestReaching',
    params: [
      { name: 'target', type: 'number' },
      { name: 'nums', type: 'number[]' },
    ],
    returns: 'number',
    tests: [
      { args: [7, [2, 3, 1, 2, 4, 3]], expected: 2 },
      { args: [4, [1, 4, 4]], expected: 1 },
      { args: [11, [1, 1, 1, 1]], expected: 0 },
      { args: [15, [5, 1, 3, 5, 10, 7, 4, 9, 2, 8]], expected: 2, hidden: true },
    ],
    hints: ['Expand to the right until the sum is big enough, then shrink from the left while it still is.'],
    solution: `function shortestReaching(target, nums) {
  let left = 0, sum = 0, best = Infinity;
  for (let right = 0; right < nums.length; right++) {
    sum += nums[right];
    while (sum >= target) { best = Math.min(best, right - left + 1); sum -= nums[left++]; }
  }
  return best === Infinity ? 0 : best;
}`,
  },

  // Stack
  {
    id: 'balanced-brackets',
    title: 'Balanced brackets',
    topic: 'Stack',
    difficulty: 'easy',
    prompt: '`s` contains only `()[]{}`. Return `true` if every bracket is closed by the right type in the right order.',
    fn: 'isBalanced',
    params: [{ name: 's', type: 'string' }],
    returns: 'boolean',
    tests: [
      { args: ['([]{})'], expected: true },
      { args: ['(]'], expected: false },
      { args: ['(('], expected: false },
      { args: ['{[()()]}'], expected: true, hidden: true },
      { args: [')('], expected: false, hidden: true },
    ],
    hints: ['Push openers; on a closer, the top of the stack must be its partner.'],
    solution: `function isBalanced(s) {
  const pairs = { ')': '(', ']': '[', '}': '{' }, stack = [];
  for (const c of s) {
    if (c in pairs) { if (stack.pop() !== pairs[c]) return false; }
    else stack.push(c);
  }
  return stack.length === 0;
}`,
  },
  {
    id: 'days-until-warmer',
    title: 'Days until warmer',
    topic: 'Stack',
    difficulty: 'medium',
    prompt: 'For each day in `temps`, return how many days you wait for a warmer one, or 0 if none comes.',
    fn: 'daysUntilWarmer',
    params: [{ name: 'temps', type: 'number[]' }],
    returns: 'number[]',
    tests: [
      { args: [[73, 74, 75, 71, 69, 72, 76, 73]], expected: [1, 1, 4, 2, 1, 1, 0, 0] },
      { args: [[30, 40, 50]], expected: [1, 1, 0] },
      { args: [[50, 40, 30]], expected: [0, 0, 0] },
      { args: [[70, 70, 71]], expected: [2, 1, 0], hidden: true },
    ],
    hints: ['Keep a stack of days still waiting, with temperatures falling from bottom to top.'],
    solution: `function daysUntilWarmer(temps) {
  const out = new Array(temps.length).fill(0), stack = [];
  temps.forEach((t, i) => {
    while (stack.length && temps[stack[stack.length - 1]] < t) { const j = stack.pop(); out[j] = i - j; }
    stack.push(i);
  });
  return out;
}`,
  },
  {
    id: 'postfix-calculator',
    title: 'Postfix calculator',
    topic: 'Stack',
    difficulty: 'medium',
    prompt:
      'Evaluate an expression in postfix order, like `["2", "1", "+", "3", "*"]` = (2 + 1) × 3. Operators are `+ - * /`; division truncates toward zero.',
    fn: 'evalPostfix',
    params: [{ name: 'tokens', type: 'string[]' }],
    returns: 'number',
    tests: [
      { args: [['2', '1', '+', '3', '*']], expected: 9 },
      { args: [['4', '13', '5', '/', '+']], expected: 6 },
      { args: [['7', '-2', '/']], expected: -3 },
      { args: [['10', '6', '9', '3', '+', '-11', '*', '/', '*', '17', '+', '5', '+']], expected: 22, hidden: true },
    ],
    hints: ['Numbers go on a stack; an operator pops two, applies, and pushes the result. Mind the order for - and /.'],
    solution: `function evalPostfix(tokens) {
  const st = [];
  for (const t of tokens) {
    if (!'+-*/'.includes(t) || t.length > 1) { st.push(Number(t)); continue; }
    const b = st.pop(), a = st.pop();
    st.push(t === '+' ? a + b : t === '-' ? a - b : t === '*' ? a * b : Math.trunc(a / b));
  }
  return st[0];
}`,
  },

  // Binary search
  {
    id: 'find-index',
    title: 'Find in a sorted array',
    topic: 'Binary search',
    difficulty: 'easy',
    prompt: 'Return the index of `target` in the sorted array `nums`, or -1. Use O(log n) time.',
    fn: 'findIndex',
    params: [
      { name: 'nums', type: 'number[]' },
      { name: 'target', type: 'number' },
    ],
    returns: 'number',
    tests: [
      { args: [[-1, 0, 3, 5, 9, 12], 9], expected: 4 },
      { args: [[-1, 0, 3, 5, 9, 12], 2], expected: -1 },
      { args: [[5], 5], expected: 0 },
      { args: [[], 1], expected: -1, hidden: true },
    ],
    hints: ['Halve the range each step by comparing with the middle.'],
    solution: `function findIndex(nums, target) {
  let lo = 0, hi = nums.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (nums[mid] === target) return mid;
    if (nums[mid] < target) lo = mid + 1; else hi = mid - 1;
  }
  return -1;
}`,
  },
  {
    id: 'first-at-least',
    title: 'First value at least X',
    topic: 'Binary search',
    difficulty: 'easy',
    prompt: 'Return the first index in sorted `nums` whose value is at least `x`, or `nums.length` if there is none.',
    fn: 'firstAtLeast',
    params: [
      { name: 'nums', type: 'number[]' },
      { name: 'x', type: 'number' },
    ],
    returns: 'number',
    tests: [
      { args: [[1, 3, 3, 5, 8], 3], expected: 1 },
      { args: [[1, 3, 3, 5, 8], 4], expected: 3 },
      { args: [[1, 2], 9], expected: 2 },
      { args: [[2, 2, 2], 1], expected: 0, hidden: true },
    ],
    hints: ['Keep the answer inside [lo, hi] and shrink until they meet.'],
    solution: `function firstAtLeast(nums, x) {
  let lo = 0, hi = nums.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (nums[mid] < x) lo = mid + 1; else hi = mid; }
  return lo;
}`,
  },
  {
    id: 'search-rotated',
    title: 'Search a rotated array',
    topic: 'Binary search',
    difficulty: 'medium',
    prompt:
      'A sorted array of distinct numbers was rotated (e.g. `[4,5,6,7,0,1,2]`). Return the index of `target`, or -1, in O(log n).',
    fn: 'searchRotated',
    params: [
      { name: 'nums', type: 'number[]' },
      { name: 'target', type: 'number' },
    ],
    returns: 'number',
    tests: [
      { args: [[4, 5, 6, 7, 0, 1, 2], 0], expected: 4 },
      { args: [[4, 5, 6, 7, 0, 1, 2], 3], expected: -1 },
      { args: [[1], 1], expected: 0 },
      { args: [[6, 7, 1, 2, 3, 4, 5], 6], expected: 0, hidden: true },
      { args: [[3, 1], 1], expected: 1, hidden: true },
    ],
    hints: ['At any midpoint, one half is still sorted. Check whether the target falls inside that half.'],
    solution: `function searchRotated(nums, target) {
  let lo = 0, hi = nums.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (nums[mid] === target) return mid;
    if (nums[lo] <= nums[mid]) {
      if (nums[lo] <= target && target < nums[mid]) hi = mid - 1; else lo = mid + 1;
    } else {
      if (nums[mid] < target && target <= nums[hi]) lo = mid + 1; else hi = mid - 1;
    }
  }
  return -1;
}`,
  },

  // Linked lists
  {
    id: 'reverse-list',
    title: 'Reverse a linked list',
    topic: 'Linked lists',
    difficulty: 'easy',
    prompt: 'Reverse the list and return its new head. Nodes are `ListNode { val, next }`; tests show lists as arrays.',
    fn: 'reverseList',
    params: [{ name: 'head', type: 'list' }],
    returns: 'list',
    tests: [
      { args: [[1, 2, 3, 4]], expected: [4, 3, 2, 1] },
      { args: [[]], expected: [] },
      { args: [[7]], expected: [7] },
      { args: [[1, 2]], expected: [2, 1], hidden: true },
    ],
    hints: ['Walk the list, pointing each node back at the previous one.'],
    solution: `function reverseList(head) {
  let prev = null;
  while (head) { const next = head.next; head.next = prev; prev = head; head = next; }
  return prev;
}`,
  },
  {
    id: 'merge-lists',
    title: 'Merge two sorted lists',
    topic: 'Linked lists',
    difficulty: 'easy',
    prompt: 'Merge two sorted linked lists into one sorted list and return its head.',
    fn: 'mergeLists',
    params: [
      { name: 'a', type: 'list' },
      { name: 'b', type: 'list' },
    ],
    returns: 'list',
    tests: [
      { args: [[1, 2, 4], [1, 3, 4]], expected: [1, 1, 2, 3, 4, 4] },
      { args: [[], []], expected: [] },
      { args: [[], [0]], expected: [0] },
      { args: [[5, 6], [1, 2, 3]], expected: [1, 2, 3, 5, 6], hidden: true },
    ],
    hints: ['A dummy head node saves special cases.'],
    solution: `function mergeLists(a, b) {
  const dummy = new ListNode(0);
  let tail = dummy;
  while (a && b) {
    if (a.val <= b.val) { tail.next = a; a = a.next; } else { tail.next = b; b = b.next; }
    tail = tail.next;
  }
  tail.next = a || b;
  return dummy.next;
}`,
  },
  {
    id: 'drop-nth-from-end',
    title: 'Remove the Nth node from the end',
    topic: 'Linked lists',
    difficulty: 'medium',
    prompt: 'Remove the `n`th node from the end of the list (1 = last) in one pass, and return the head.',
    fn: 'dropNthFromEnd',
    params: [
      { name: 'head', type: 'list' },
      { name: 'n', type: 'number' },
    ],
    returns: 'list',
    tests: [
      { args: [[1, 2, 3, 4, 5], 2], expected: [1, 2, 3, 5] },
      { args: [[1], 1], expected: [] },
      { args: [[1, 2], 1], expected: [1] },
      { args: [[1, 2], 2], expected: [2], hidden: true },
    ],
    hints: ['Move a lead pointer n steps ahead, then move both until the lead reaches the end.'],
    solution: `function dropNthFromEnd(head, n) {
  const dummy = new ListNode(0, head);
  let lead = dummy, lag = dummy;
  for (let i = 0; i <= n; i++) lead = lead.next;
  while (lead) { lead = lead.next; lag = lag.next; }
  lag.next = lag.next.next;
  return dummy.next;
}`,
  },

  // Trees
  {
    id: 'tree-depth',
    title: 'Depth of a tree',
    topic: 'Trees',
    difficulty: 'easy',
    prompt:
      'Return the number of nodes on the longest path from the root down to a leaf. Nodes are `TreeNode { val, left, right }`; tests show trees in level order with `null` for gaps.',
    fn: 'treeDepth',
    params: [{ name: 'root', type: 'tree' }],
    returns: 'number',
    tests: [
      { args: [[3, 9, 20, null, null, 15, 7]], expected: 3 },
      { args: [[]], expected: 0 },
      { args: [[1, null, 2]], expected: 2 },
      { args: [[1, 2, null, 3, null, 4]], expected: 4, hidden: true },
    ],
    hints: ['Depth of a node = 1 + the deeper of its two children.'],
    solution: `function treeDepth(root) {
  return root ? 1 + Math.max(treeDepth(root.left), treeDepth(root.right)) : 0;
}`,
  },
  {
    id: 'mirror-tree',
    title: 'Mirror a tree',
    topic: 'Trees',
    difficulty: 'easy',
    prompt: 'Swap every node\'s left and right children and return the root.',
    fn: 'mirrorTree',
    params: [{ name: 'root', type: 'tree' }],
    returns: 'tree',
    tests: [
      { args: [[4, 2, 7, 1, 3, 6, 9]], expected: [4, 7, 2, 9, 6, 3, 1] },
      { args: [[2, 1, 3]], expected: [2, 3, 1] },
      { args: [[]], expected: [] },
      { args: [[1, 2]], expected: [1, null, 2], hidden: true },
    ],
    hints: ['Swap the children, then mirror each child.'],
    solution: `function mirrorTree(root) {
  if (!root) return null;
  [root.left, root.right] = [mirrorTree(root.right), mirrorTree(root.left)];
  return root;
}`,
  },
  {
    id: 'tree-levels',
    title: 'Tree level by level',
    topic: 'Trees',
    difficulty: 'medium',
    prompt: 'Return the values of each level of the tree, top to bottom, left to right within a level.',
    fn: 'treeLevels',
    params: [{ name: 'root', type: 'tree' }],
    returns: 'number[][]',
    tests: [
      { args: [[3, 9, 20, null, null, 15, 7]], expected: [[3], [9, 20], [15, 7]] },
      { args: [[1]], expected: [[1]] },
      { args: [[]], expected: [] },
      { args: [[1, 2, 3, 4, null, null, 5]], expected: [[1], [2, 3], [4, 5]], hidden: true },
    ],
    hints: ['Use a queue, and process it one level at a time by its length.'],
    solution: `function treeLevels(root) {
  const out = [];
  let level = root ? [root] : [];
  while (level.length) {
    out.push(level.map((n) => n.val));
    level = level.flatMap((n) => [n.left, n.right].filter(Boolean));
  }
  return out;
}`,
  },
  {
    id: 'valid-search-tree',
    title: 'Is it a valid search tree?',
    topic: 'Trees',
    difficulty: 'medium',
    prompt: 'Return `true` if every node is greater than everything in its left subtree and less than everything in its right subtree.',
    fn: 'isSearchTree',
    params: [{ name: 'root', type: 'tree' }],
    returns: 'boolean',
    tests: [
      { args: [[2, 1, 3]], expected: true },
      { args: [[5, 1, 4, null, null, 3, 6]], expected: false },
      { args: [[]], expected: true },
      { args: [[5, 4, 6, null, null, 3, 7]], expected: false, hidden: true },
      { args: [[2, 2, 2]], expected: false, hidden: true },
    ],
    hints: ['Checking each node only against its children isn\'t enough.', 'Pass down the allowed range (low, high).'],
    solution: `function isSearchTree(root, lo = -Infinity, hi = Infinity) {
  if (!root) return true;
  if (root.val <= lo || root.val >= hi) return false;
  return isSearchTree(root.left, lo, root.val) && isSearchTree(root.right, root.val, hi);
}`,
  },

  // Graphs
  {
    id: 'count-islands',
    title: 'Count islands',
    topic: 'Graphs',
    difficulty: 'medium',
    prompt: '`grid` is rows of `"1"` (land) and `"0"` (water). Land cells touching up, down, left or right form one island. Return how many islands there are.',
    fn: 'countIslands',
    params: [{ name: 'grid', type: 'string[][]' }],
    returns: 'number',
    tests: [
      {
        args: [
          [
            ['1', '1', '0', '0'],
            ['1', '0', '0', '1'],
            ['0', '0', '1', '1'],
          ],
        ],
        expected: 2,
      },
      { args: [[['0']]], expected: 0 },
      {
        args: [
          [
            ['1', '0', '1'],
            ['0', '1', '0'],
            ['1', '0', '1'],
          ],
        ],
        expected: 5,
      },
      { args: [[['1', '1', '1'], ['1', '0', '1'], ['1', '1', '1']]], expected: 1, hidden: true },
    ],
    hints: ['When you find land, flood-fill the whole island so you don\'t count it again.'],
    solution: `function countIslands(grid) {
  let count = 0;
  const sink = (r, c) => {
    if (r < 0 || c < 0 || r >= grid.length || c >= grid[0].length || grid[r][c] !== '1') return;
    grid[r][c] = '0';
    sink(r + 1, c); sink(r - 1, c); sink(r, c + 1); sink(r, c - 1);
  };
  for (let r = 0; r < grid.length; r++)
    for (let c = 0; c < grid[0].length; c++)
      if (grid[r][c] === '1') { count++; sink(r, c); }
  return count;
}`,
  },
  {
    id: 'can-finish-courses',
    title: 'Can every course be finished?',
    topic: 'Graphs',
    difficulty: 'medium',
    prompt:
      'There are `n` courses numbered 0 to n − 1. Each pair `[a, b]` in `prereqs` means b must be taken before a. Return `true` if there is an order that finishes them all.',
    fn: 'canFinish',
    params: [
      { name: 'n', type: 'number' },
      { name: 'prereqs', type: 'number[][]' },
    ],
    returns: 'boolean',
    tests: [
      { args: [2, [[1, 0]]], expected: true },
      { args: [2, [[1, 0], [0, 1]]], expected: false },
      { args: [4, [[1, 0], [2, 1], [3, 2]]], expected: true },
      { args: [3, [[0, 1], [1, 2], [2, 0]]], expected: false, hidden: true },
      { args: [1, []], expected: true, hidden: true },
    ],
    hints: ['This is cycle detection in a directed graph.', 'Repeatedly take courses with no remaining prerequisites (Kahn\'s algorithm).'],
    solution: `function canFinish(n, prereqs) {
  const indeg = new Array(n).fill(0), next = Array.from({ length: n }, () => []);
  for (const [a, b] of prereqs) { next[b].push(a); indeg[a]++; }
  const queue = indeg.flatMap((d, i) => (d === 0 ? [i] : []));
  let done = 0;
  while (queue.length) { const c = queue.shift(); done++; for (const x of next[c]) if (--indeg[x] === 0) queue.push(x); }
  return done === n;
}`,
  },

  // Dynamic programming
  {
    id: 'stair-ways',
    title: 'Ways up the stairs',
    topic: 'Dynamic programming',
    difficulty: 'easy',
    prompt: 'You can climb 1 or 2 steps at a time. Return how many different ways there are to climb `n` steps.',
    fn: 'stairWays',
    params: [{ name: 'n', type: 'number' }],
    returns: 'number',
    tests: [
      { args: [2], expected: 2 },
      { args: [3], expected: 3 },
      { args: [1], expected: 1 },
      { args: [10], expected: 89, hidden: true },
      { args: [40], expected: 165580141, hidden: true },
    ],
    hints: ['The last move was a 1 or a 2, so ways(n) = ways(n − 1) + ways(n − 2).', 'n = 40 is slow without remembering earlier answers.'],
    solution: `function stairWays(n) {
  let a = 1, b = 1;
  for (let i = 2; i <= n; i++) [a, b] = [b, a + b];
  return b;
}`,
  },
  {
    id: 'fewest-coins',
    title: 'Fewest coins',
    topic: 'Dynamic programming',
    difficulty: 'medium',
    prompt: 'Return the fewest coins (any number of each denomination) that make `amount`, or -1 if it can\'t be made.',
    fn: 'fewestCoins',
    params: [
      { name: 'coins', type: 'number[]' },
      { name: 'amount', type: 'number' },
    ],
    returns: 'number',
    tests: [
      { args: [[1, 2, 5], 11], expected: 3 },
      { args: [[2], 3], expected: -1 },
      { args: [[1], 0], expected: 0 },
      { args: [[1, 3, 4], 6], expected: 2, hidden: true },
      { args: [[186, 419, 83, 408], 6249], expected: 20, hidden: true },
    ],
    hints: ['Greedy fails for [1, 3, 4] and 6.', 'best[a] = 1 + min(best[a − coin]) over every coin.'],
    solution: `function fewestCoins(coins, amount) {
  const best = new Array(amount + 1).fill(Infinity);
  best[0] = 0;
  for (let a = 1; a <= amount; a++) for (const c of coins) if (c <= a) best[a] = Math.min(best[a], best[a - c] + 1);
  return best[amount] === Infinity ? -1 : best[amount];
}`,
  },
  {
    id: 'longest-rising',
    title: 'Longest rising subsequence',
    topic: 'Dynamic programming',
    difficulty: 'medium',
    prompt: 'Return the length of the longest strictly increasing subsequence of `nums` (elements in order, not necessarily next to each other).',
    fn: 'longestRising',
    params: [{ name: 'nums', type: 'number[]' }],
    returns: 'number',
    tests: [
      { args: [[10, 9, 2, 5, 3, 7, 101, 18]], expected: 4 },
      { args: [[7, 7, 7]], expected: 1 },
      { args: [[0, 1, 0, 3, 2, 3]], expected: 4 },
      { args: [[]], expected: 0, hidden: true },
    ],
    hints: ['O(n²): len[i] = 1 + max len[j] for j < i with nums[j] < nums[i].', 'O(n log n): keep the smallest tail for each length and binary search it.'],
    solution: `function longestRising(nums) {
  const tails = [];
  for (const x of nums) {
    let lo = 0, hi = tails.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (tails[m] < x) lo = m + 1; else hi = m; }
    tails[lo] = x;
  }
  return tails.length;
}`,
  },

  // Strings
  {
    id: 'run-length',
    title: 'Run-length encode',
    topic: 'Strings',
    difficulty: 'easy',
    prompt: 'Replace each run of the same character with the character and its count: `"aaabcc"` → `"a3b1c2"`.',
    fn: 'runLength',
    params: [{ name: 's', type: 'string' }],
    returns: 'string',
    tests: [
      { args: ['aaabcc'], expected: 'a3b1c2' },
      { args: [''], expected: '' },
      { args: ['z'], expected: 'z1' },
      { args: ['aabbaa'], expected: 'a2b2a2', hidden: true },
    ],
    hints: ['Count while the next character matches; write out when it changes.'],
    solution: `function runLength(s) {
  let out = '';
  for (let i = 0; i < s.length; ) {
    let j = i;
    while (s[j] === s[i]) j++;
    out += s[i] + (j - i);
    i = j;
  }
  return out;
}`,
  },
  {
    id: 'common-prefix',
    title: 'Longest common prefix',
    topic: 'Strings',
    difficulty: 'easy',
    prompt: 'Return the longest string that every word in `words` starts with.',
    fn: 'commonPrefix',
    params: [{ name: 'words', type: 'string[]' }],
    returns: 'string',
    tests: [
      { args: [['flower', 'flow', 'flight']], expected: 'fl' },
      { args: [['dog', 'racecar', 'car']], expected: '' },
      { args: [['solo']], expected: 'solo' },
      { args: [['ab', 'a']], expected: 'a', hidden: true },
    ],
    hints: ['Compare character by character against the first word.'],
    solution: `function commonPrefix(words) {
  let p = words[0] || '';
  for (const w of words) while (!w.startsWith(p)) p = p.slice(0, -1);
  return p;
}`,
  },

  // Practical JS
  {
    id: 'flatten-object',
    title: 'Flatten a nested object',
    topic: 'Practical JS',
    difficulty: 'medium',
    prompt:
      'Turn a nested object into one level with dotted keys: `{ a: { b: 1, c: { d: 2 } }, e: 3 }` → `{ "a.b": 1, "a.c.d": 2, "e": 3 }`.\n\nArrays and other non-object values are kept as they are. Empty nested objects are dropped.',
    fn: 'flatten',
    params: [{ name: 'obj', type: 'object' }],
    returns: 'object',
    tests: [
      { args: [{ a: { b: 1, c: { d: 2 } }, e: 3 }], expected: { 'a.b': 1, 'a.c.d': 2, e: 3 } },
      { args: [{}], expected: {} },
      { args: [{ list: [1, 2], name: 'x' }], expected: { list: [1, 2], name: 'x' } },
      { args: [{ a: { b: null, c: {} } }], expected: { 'a.b': null }, hidden: true },
    ],
    hints: ['Recurse with the key prefix so far.', 'null is typeof "object", so check for it.'],
    solution: `function flatten(obj, prefix = '', out = {}) {
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? prefix + '.' + k : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) flatten(v, key, out);
    else out[key] = v;
  }
  return out;
}`,
  },
  {
    id: 'chunk-array',
    title: 'Split into chunks',
    topic: 'Practical JS',
    difficulty: 'easy',
    prompt: 'Split `items` into arrays of length `size`; the last one holds whatever is left.',
    fn: 'chunk',
    params: [
      { name: 'items', type: 'number[]' },
      { name: 'size', type: 'number' },
    ],
    returns: 'number[][]',
    tests: [
      { args: [[1, 2, 3, 4, 5], 2], expected: [[1, 2], [3, 4], [5]] },
      { args: [[], 3], expected: [] },
      { args: [[1, 2, 3], 5], expected: [[1, 2, 3]] },
      { args: [[1, 2, 3, 4], 1], expected: [[1], [2], [3], [4]], hidden: true },
    ],
    hints: ['Step through the array `size` at a time and slice.'],
    solution: `function chunk(items, size) {
  const out = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}`,
  },
];

/** Everything on the Practice page: function problems, then SQL. */
export const PROBLEMS: Problem[] = [...FUNCTION_PROBLEMS, ...SQL_PROBLEMS];

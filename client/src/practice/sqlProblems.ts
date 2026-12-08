// SQL problems. Every reference query is run against every dataset in
// problems.test.ts.
import type { SqlProblem, SqlTable, SqlValue } from './types';

const T = {
  customers: { name: 'customers', columns: [{ name: 'id', type: 'INTEGER' }, { name: 'name', type: 'TEXT' }, { name: 'city', type: 'TEXT' }] },
  orders: {
    name: 'orders',
    columns: [
      { name: 'id', type: 'INTEGER' },
      { name: 'customer_id', type: 'INTEGER' },
      { name: 'total', type: 'REAL' },
      { name: 'ordered_on', type: 'TEXT' },
    ],
  },
  departments: { name: 'departments', columns: [{ name: 'id', type: 'INTEGER' }, { name: 'name', type: 'TEXT' }] },
  employees: {
    name: 'employees',
    columns: [
      { name: 'id', type: 'INTEGER' },
      { name: 'name', type: 'TEXT' },
      { name: 'dept_id', type: 'INTEGER' },
      { name: 'salary', type: 'INTEGER' },
      { name: 'manager_id', type: 'INTEGER' },
    ],
  },
  users: { name: 'users', columns: [{ name: 'id', type: 'INTEGER' }, { name: 'email', type: 'TEXT' }] },
} satisfies Record<string, SqlTable>;

const CUSTOMERS: SqlValue[][] = [
  [1, 'Ana', 'Houston'],
  [2, 'Ben', 'Austin'],
  [3, 'Cy', 'Dallas'],
  [4, 'Dee', 'Houston'],
];
const DEPARTMENTS: SqlValue[][] = [
  [1, 'Engineering'],
  [2, 'Sales'],
  [3, 'Legal'],
];
const EMPLOYEES: SqlValue[][] = [
  [1, 'Ava', 1, 150000, null],
  [2, 'Bo', 1, 160000, 1],
  [3, 'Cal', 2, 90000, 1],
  [4, 'Dot', 2, 95000, 3],
  [5, 'Eve', 2, 80000, 3],
];

export const SQL_PROBLEMS: SqlProblem[] = [
  {
    kind: 'sql',
    id: 'sql-never-ordered',
    title: 'Customers with no orders',
    topic: 'SQL',
    difficulty: 'easy',
    prompt: 'Return the `name` of every customer who has never placed an order.',
    tables: [T.customers, T.orders],
    tests: [
      {
        data: {
          customers: CUSTOMERS,
          orders: [
            [1, 1, 20, '2026-01-03'],
            [2, 3, 15.5, '2026-01-09'],
            [3, 1, 40, '2026-02-01'],
          ],
        },
        expected: { columns: ['name'], rows: [['Ben'], ['Dee']] },
      },
      { data: { customers: [[1, 'Eli', 'Waco'], [2, 'Fay', 'Waco']], orders: [] }, expected: { columns: ['name'], rows: [['Eli'], ['Fay']] }, hidden: true },
      { data: { customers: [[1, 'Gus', 'Tyler']], orders: [[1, 1, 10, '2026-03-01']] }, expected: { columns: ['name'], rows: [] }, hidden: true },
    ],
    hints: ['A LEFT JOIN keeps customers with no match; the order columns are NULL for them.', 'NOT EXISTS works too.'],
    solution: `SELECT c.name
FROM customers c
LEFT JOIN orders o ON o.customer_id = c.id
WHERE o.id IS NULL;`,
  },
  {
    kind: 'sql',
    id: 'sql-above-manager',
    title: 'Paid more than their manager',
    topic: 'SQL',
    difficulty: 'easy',
    prompt: 'Return the `name` of every employee whose salary is higher than their manager\'s. `manager_id` points at another row of `employees`.',
    tables: [T.employees],
    tests: [
      { data: { employees: EMPLOYEES }, expected: { columns: ['name'], rows: [['Bo'], ['Dot']] } },
      { data: { employees: [[1, 'Fin', 1, 100, null], [2, 'Gil', 1, 100, 1]] }, expected: { columns: ['name'], rows: [] }, hidden: true },
    ],
    hints: ['Join the table to itself: one copy for the employee, one for the manager.'],
    solution: `SELECT e.name
FROM employees e
JOIN employees m ON e.manager_id = m.id
WHERE e.salary > m.salary;`,
  },
  {
    kind: 'sql',
    id: 'sql-repeated-emails',
    title: 'Repeated emails',
    topic: 'SQL',
    difficulty: 'easy',
    prompt: 'Return each `email` that appears on more than one user, once.',
    tables: [T.users],
    tests: [
      {
        data: { users: [[1, 'a@x.com'], [2, 'b@x.com'], [3, 'a@x.com'], [4, 'c@x.com'], [5, 'b@x.com'], [6, 'a@x.com']] },
        expected: { columns: ['email'], rows: [['a@x.com'], ['b@x.com']] },
      },
      { data: { users: [[1, 'z@x.com']] }, expected: { columns: ['email'], rows: [] }, hidden: true },
    ],
    hints: ['GROUP BY the email, then filter groups with HAVING.'],
    solution: `SELECT email
FROM users
GROUP BY email
HAVING COUNT(*) > 1;`,
  },
  {
    kind: 'sql',
    id: 'sql-dept-headcount',
    title: 'Headcount per department',
    topic: 'SQL',
    difficulty: 'easy',
    prompt: 'Return every department\'s `name` and `headcount` (its number of employees), including departments with nobody in them. Order by department name.',
    tables: [T.departments, T.employees],
    ordered: true,
    tests: [
      { data: { departments: DEPARTMENTS, employees: EMPLOYEES }, expected: { columns: ['name', 'headcount'], rows: [['Engineering', 2], ['Legal', 0], ['Sales', 3]] } },
      { data: { departments: [[1, 'Ops']], employees: [] }, expected: { columns: ['name', 'headcount'], rows: [['Ops', 0]] }, hidden: true },
    ],
    hints: ['COUNT(*) counts the NULL row a LEFT JOIN makes for an empty department. COUNT(e.id) doesn\'t.'],
    solution: `SELECT d.name, COUNT(e.id) AS headcount
FROM departments d
LEFT JOIN employees e ON e.dept_id = d.id
GROUP BY d.id, d.name
ORDER BY d.name;`,
  },
  {
    kind: 'sql',
    id: 'sql-top-earner',
    title: 'Top earner in each department',
    topic: 'SQL',
    difficulty: 'medium',
    prompt:
      'For each department, return the `department` name, `employee` name and `salary` of its highest-paid employee. If several are tied, return all of them. Departments with no employees are left out.',
    tables: [T.departments, T.employees],
    tests: [
      {
        data: {
          departments: DEPARTMENTS,
          employees: [
            [1, 'Ava', 1, 150000, null],
            [2, 'Bo', 1, 160000, 1],
            [3, 'Cal', 2, 90000, 1],
            [4, 'Dot', 2, 95000, 3],
            [5, 'Eve', 2, 95000, 3],
          ],
        },
        expected: {
          columns: ['department', 'employee', 'salary'],
          rows: [
            ['Engineering', 'Bo', 160000],
            ['Sales', 'Dot', 95000],
            ['Sales', 'Eve', 95000],
          ],
        },
      },
      {
        data: { departments: [[1, 'Ops']], employees: [[1, 'Hal', 1, 50, null]] },
        expected: { columns: ['department', 'employee', 'salary'], rows: [['Ops', 'Hal', 50]] },
        hidden: true,
      },
    ],
    hints: ['Compare each salary with the MAX for its department (a correlated subquery).', 'Or rank with RANK() OVER (PARTITION BY dept_id ORDER BY salary DESC) and keep rank 1.'],
    solution: `SELECT d.name AS department, e.name AS employee, e.salary
FROM employees e
JOIN departments d ON d.id = e.dept_id
WHERE e.salary = (SELECT MAX(salary) FROM employees x WHERE x.dept_id = e.dept_id);`,
  },
  {
    kind: 'sql',
    id: 'sql-second-highest',
    title: 'Second-highest salary',
    topic: 'SQL',
    difficulty: 'medium',
    prompt: 'Return one row with one column, `second_highest`: the second-highest distinct salary, or NULL when there isn\'t one.',
    tables: [T.employees],
    tests: [
      {
        data: { employees: [[1, 'A', 1, 100, null], [2, 'B', 1, 200, null], [3, 'C', 1, 300, null], [4, 'D', 1, 300, null]] },
        expected: { columns: ['second_highest'], rows: [[200]] },
      },
      { data: { employees: [[1, 'A', 1, 100, null], [2, 'B', 1, 100, null]] }, expected: { columns: ['second_highest'], rows: [[null]] }, hidden: true },
      { data: { employees: [[1, 'A', 1, 50, null]] }, expected: { columns: ['second_highest'], rows: [[null]] }, hidden: true },
    ],
    hints: ['DISTINCT, ORDER BY … DESC, LIMIT 1 OFFSET 1.', 'Wrapping it in an outer SELECT (…) turns "no rows" into NULL.'],
    solution: `SELECT (
  SELECT DISTINCT salary FROM employees ORDER BY salary DESC LIMIT 1 OFFSET 1
) AS second_highest;`,
  },
  {
    kind: 'sql',
    id: 'sql-monthly-revenue',
    title: 'Revenue by month',
    topic: 'SQL',
    difficulty: 'medium',
    prompt: 'Return `month` (as `YYYY-MM`) and `revenue` (the sum of order totals that month) for every month with orders, oldest first.',
    tables: [T.orders],
    ordered: true,
    tests: [
      {
        data: {
          orders: [
            [1, 1, 20, '2026-01-03'],
            [2, 3, 15.5, '2026-01-09'],
            [3, 1, 40, '2026-02-01'],
            [4, 2, 10, '2026-02-28'],
            [5, 2, 5.25, '2026-04-15'],
          ],
        },
        expected: { columns: ['month', 'revenue'], rows: [['2026-01', 35.5], ['2026-02', 50], ['2026-04', 5.25]] },
      },
      {
        data: { orders: [[1, 1, 9.99, '2025-12-31'], [2, 1, 0.01, '2026-01-01']] },
        expected: { columns: ['month', 'revenue'], rows: [['2025-12', 9.99], ['2026-01', 0.01]] },
        hidden: true,
      },
    ],
    hints: ["SQLite formats dates with strftime('%Y-%m', ordered_on). substr(ordered_on, 1, 7) works too."],
    solution: `SELECT strftime('%Y-%m', ordered_on) AS month, SUM(total) AS revenue
FROM orders
GROUP BY month
ORDER BY month;`,
  },
  {
    kind: 'sql',
    id: 'sql-running-total',
    title: 'Running total per customer',
    topic: 'SQL',
    difficulty: 'medium',
    prompt:
      'For every order return `customer_id`, `ordered_on`, `total` and `running_total`: what that customer has spent up to and including this order, by date.\n\nOrder by `customer_id`, then `ordered_on`.',
    tables: [T.orders],
    ordered: true,
    tests: [
      {
        data: {
          orders: [
            [1, 1, 20, '2026-01-03'],
            [2, 2, 15, '2026-01-09'],
            [3, 1, 40, '2026-02-01'],
            [4, 2, 10, '2026-02-28'],
            [5, 1, 5, '2026-04-15'],
          ],
        },
        expected: {
          columns: ['customer_id', 'ordered_on', 'total', 'running_total'],
          rows: [
            [1, '2026-01-03', 20, 20],
            [1, '2026-02-01', 40, 60],
            [1, '2026-04-15', 5, 65],
            [2, '2026-01-09', 15, 15],
            [2, '2026-02-28', 10, 25],
          ],
        },
      },
      {
        data: { orders: [[1, 7, 3, '2026-05-02'], [2, 7, 4, '2026-05-01']] },
        expected: {
          columns: ['customer_id', 'ordered_on', 'total', 'running_total'],
          rows: [
            [7, '2026-05-01', 4, 4],
            [7, '2026-05-02', 3, 7],
          ],
        },
        hidden: true,
      },
    ],
    hints: ['A window function: SUM(total) OVER (PARTITION BY … ORDER BY …).'],
    solution: `SELECT customer_id, ordered_on, total,
  SUM(total) OVER (PARTITION BY customer_id ORDER BY ordered_on) AS running_total
FROM orders
ORDER BY customer_id, ordered_on;`,
  },
  {
    kind: 'sql',
    id: 'sql-top-customers',
    title: 'Top three customers',
    topic: 'SQL',
    difficulty: 'easy',
    prompt: 'Return the `name` and `total_spent` of the three customers who spent the most, biggest first. Only customers with at least one order count.',
    tables: [T.customers, T.orders],
    ordered: true,
    tests: [
      {
        data: {
          customers: CUSTOMERS,
          orders: [
            [1, 1, 20, '2026-01-03'],
            [2, 3, 15.5, '2026-01-09'],
            [3, 1, 40, '2026-02-01'],
            [4, 2, 70, '2026-02-02'],
            [5, 4, 5, '2026-02-03'],
            [6, 3, 30, '2026-02-04'],
          ],
        },
        expected: { columns: ['name', 'total_spent'], rows: [['Ben', 70], ['Ana', 60], ['Cy', 45.5]] },
      },
      {
        data: { customers: [[1, 'Eli', 'Waco'], [2, 'Fay', 'Waco']], orders: [[1, 2, 10, '2026-01-01']] },
        expected: { columns: ['name', 'total_spent'], rows: [['Fay', 10]] },
        hidden: true,
      },
    ],
    hints: ['JOIN, GROUP BY the customer, ORDER BY the sum descending, LIMIT 3.'],
    solution: `SELECT c.name, SUM(o.total) AS total_spent
FROM customers c
JOIN orders o ON o.customer_id = c.id
GROUP BY c.id, c.name
ORDER BY total_spent DESC
LIMIT 3;`,
  },
];

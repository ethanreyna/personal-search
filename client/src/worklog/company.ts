import type { Activity, Company } from './types';

/** Normalized employer name, for matching. Same rule as the server's. */
export function companyKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/\b(inc|llc|ltd|corp|corporation|co|company|l\.?p|plc)\b\.?/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const STOP = new Set(['the', 'group', 'systems', 'technologies', 'technology', 'solutions', 'services', 'global', 'labs', 'health', 'holdings']);

/** Whether `text` (sender name, domain and subject of a follow-up) names this employer. */
export function textNamesEmployer(text: string, employer: string): boolean {
  const key = companyKey(employer);
  if (!key) return false;
  const words = ` ${companyKey(text)} `;
  if (words.includes(` ${key} `)) return true;
  // "Veeva Systems" matches mail from "Veeva Rembrandt Assessment" by its first distinctive word.
  const first = key.split(' ').find((w) => w.length >= 4 && !STOP.has(w));
  if (first && words.includes(` ${first} `)) return true;
  // And a domain like "veeva.com" or "affirm.com" with no spaces around it.
  return !key.includes(' ') && key.length >= 4 && new RegExp(`\\b${key}\\b`).test(text.toLowerCase());
}

export function findCompany(companies: Company[], name: string): Company | undefined {
  const key = companyKey(name);
  return key ? companies.find((c) => companyKey(c.name) === key) : undefined;
}

/** Fills the address and website from the address book when the row doesn't have them. */
export function withCompanyDetails(a: Activity, companies: Company[]): Activity {
  const c = findCompany(companies, a.employer);
  if (!c) return a;
  return { ...a, employerAddress: a.employerAddress || c.address || null, employerWebsite: a.employerWebsite || c.website || null };
}

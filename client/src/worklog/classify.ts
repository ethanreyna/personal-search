// Sorts one email into an application, a follow-up on an application, a
// contact you made, or noise, and pulls out the fields the TWC log needs.
import type { MailMessage } from './types';
import {
  APPLICATION_SUBJECTS,
  ATS_DOMAINS,
  BODY_TITLE_PATTERNS,
  FREEMAIL,
  GENERIC_LOCAL_PARTS,
  GENERIC_SENDER_NAMES,
  JOB_WORDS,
  NOISE_SENDERS,
  NOISE_SUBJECTS,
  RESULT_SIGNALS,
} from './rules';

export type Classification =
  | {
      kind: 'application';
      employer: string;
      jobTitle: string;
      confidence: number;
      /** True when a field is missing and the body might supply it. */
      wantsBody: boolean;
    }
  | { kind: 'result'; result: string; confidence: number }
  | { kind: 'contact'; employer: string; contactPerson: string; jobTitle: string; confidence: number }
  | { kind: 'noise'; reason: string };

/** Confidence at or above which an imported row is logged as confirmed instead of waiting for review. */
export const CONFIRM_AT = 0.8;

const tidy = (s: string) =>
  s
    .replace(/[’‘]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\s+/g, ' ')
    .trim();

const clean = (s: string | undefined) => {
  let t = tidy(s ?? '')
    .replace(/^["']+|["'!.,:;]+$/g, '')
    .trim();
  // Drop a bracket only when it has no partner: keep "(Disputes Platform)".
  const count = (ch: string) => t.split(ch).length - 1;
  if (t.startsWith('(') && count('(') > count(')')) t = t.slice(1);
  if (t.endsWith(')') && count(')') > count('(')) t = t.slice(0, -1);
  return t.trim();
};

const PRONOUNS = /^(?:us|our team|the team|you|our company)$/i;

const capitalize = (s: string) => s.replace(/(^|[\s-])([a-z])/g, (_, a, b) => a + b.toUpperCase());

function domainOf(address: string): string {
  return address.split('@')[1]?.toLowerCase() ?? '';
}

/** The employer, as far as the sender tells it: "Veeva Systems", "oxy@myworkday.com" → "Oxy". */
export function employerFromSender(fromName: string, fromAddress: string): string {
  const [local = '', domain = ''] = fromAddress.toLowerCase().split('@');

  // Workday mails from "<company>@myworkday.com" or "<x>@<company>.myworkday.com".
  if (/myworkday(?:jobs)?\.com$/.test(domain)) {
    if (local && !GENERIC_LOCAL_PARTS.test(local)) return capitalize(local.replace(/[._]+/g, ' '));
    const sub = domain.split('.')[0];
    if (sub && !/^(?:myworkday|myworkdayjobs|wd\d+)$/.test(sub)) return capitalize(sub);
  }

  const name = tidy(fromName)
    .replace(/\s*(?:@|via)\s.+$/i, '')
    .replace(/\s+(?:hiring team|recruiting(?: team)?|talent acquisition(?: team)?|talent team|careers|jobs|people team|hr|team|rembrandt assessment|assessment)$/i, '')
    .trim();
  if (name && !GENERIC_SENDER_NAMES.test(name) && !name.includes('@')) return name;

  // An employer's own domain (not an ATS or webmail) names it.
  if (domain && !ATS_DOMAINS.some((re) => re.test(domain)) && !FREEMAIL.test(domain)) {
    const parts = domain.split('.');
    const label = parts.length > 2 ? parts[parts.length - 2] : parts[0];
    if (label && !/^(?:linkedin|indeed|mail|email|e)$/.test(label)) return capitalize(label);
  }
  return '';
}

/** A job title stated in the body of a confirmation, if there is one. */
export function titleFromBody(body: string | undefined): string {
  if (!body) return '';
  const text = body.replace(/\r/g, '');
  for (const re of BODY_TITLE_PATTERNS) {
    const t = clean(text.match(re)?.groups?.title);
    if (t && t.length <= 80) return t;
  }
  return '';
}

function isNoiseSender(m: MailMessage): boolean {
  const who = `${m.fromName} <${m.fromAddress}>`;
  return NOISE_SENDERS.some((re) => re.test(who));
}

function classifySent(m: MailMessage): Classification {
  const text = `${m.subject}\n${m.body ?? ''}`;
  const to = m.to.find((t) => t.address && !FREEMAIL.test(domainOf(t.address))) ?? m.to[0];
  if (!to || !JOB_WORDS.test(text)) return { kind: 'noise', reason: 'sent mail not about a role' };
  const domain = domainOf(to.address);
  const employer = FREEMAIL.test(domain) ? '' : employerFromSender('', to.address);
  return {
    kind: 'contact',
    employer,
    contactPerson: tidy(to.name) || to.address,
    jobTitle: titleFromBody(m.body) || '',
    // Sent mail always goes to review: only you know whether it was about a role.
    confidence: 0.5,
  };
}

export function classify(m: MailMessage): Classification {
  if (m.sent) return classifySent(m);
  if (isNoiseSender(m)) return { kind: 'noise', reason: 'alert or newsletter sender' };

  const subject = tidy(m.subject);
  const domain = domainOf(m.fromAddress);
  const fromAts = ATS_DOMAINS.some((re) => re.test(domain));

  for (const re of APPLICATION_SUBJECTS) {
    const hit = subject.match(re);
    if (!hit) continue;
    let employer = clean(hit.groups?.company);
    if (PRONOUNS.test(employer)) employer = '';
    let jobTitle = clean(hit.groups?.title);
    let confidence = 0.95;

    if (!employer) {
      employer = employerFromSender(m.fromName, m.fromAddress);
      confidence = Math.min(confidence, employer ? 0.85 : 0.3);
    }
    if (!jobTitle) {
      jobTitle = titleFromBody(m.body);
      confidence = Math.min(confidence, jobTitle ? 0.75 : 0.3);
    }
    return { kind: 'application', employer, jobTitle, confidence, wantsBody: !jobTitle || !employer };
  }

  if (NOISE_SUBJECTS.some((re) => re.test(subject))) return { kind: 'noise', reason: 'alert or suggestion' };

  const text = `${subject}\n${(m.body ?? '').slice(0, 3000)}`;
  // Follow-ups. Whether one belongs to an application you made is decided when it's
  // matched by employer, so mail from an unrelated sender is dropped there.
  for (const s of RESULT_SIGNALS) {
    if (s.re.test(text)) return { kind: 'result', result: s.result, confidence: fromAts ? 0.9 : 0.8 };
  }
  if (/^re:/i.test(subject) && JOB_WORDS.test(text)) return { kind: 'result', result: 'Recruiter replied', confidence: 0.6 };
  return { kind: 'noise', reason: 'no match' };
}

/** Whether the body is worth parsing for this message (it's skipped for everything else). */
export function wantsBody(m: MailMessage): boolean {
  if (m.sent) return JOB_WORDS.test(m.subject) || /^re:/i.test(m.subject);
  const c = classify(m);
  if (c.kind === 'application') return c.wantsBody;
  if (c.kind === 'result') return true;
  // A follow-up may only show its signal in the body.
  const domain = domainOf(m.fromAddress);
  return c.kind === 'noise' && c.reason === 'no match' &&(ATS_DOMAINS.some((re) => re.test(domain)) || /^re:/i.test(m.subject));
}

/** Text that identifies the employer of a follow-up, for matching it to an application. */
export function followUpText(m: MailMessage): string {
  return `${m.fromName} ${domainOf(m.fromAddress)} ${m.subject}`.toLowerCase();
}

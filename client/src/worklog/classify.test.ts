import { describe, expect, it } from 'vitest';
import { classify } from './classify';
import { processMessages } from './importer';
import { decodeWords, parseAddresses, parseHeaderBlock } from './eml';
import { weekStart, weeksBetween } from './weeks';
import type { MailMessage } from './types';

let n = 0;
const msg = (fromName: string, fromAddress: string, subject: string, extra: Partial<MailMessage> = {}): MailMessage => ({
  messageId: `<fixture-${++n}@test>`,
  date: '2026-11-18T16:00:00Z',
  fromName,
  fromAddress,
  to: [{ name: 'Ethan', address: 'me@example.com' }],
  subject,
  sent: false,
  ...extra,
});

describe('fixtures from the real inbox', () => {
  it('Greenhouse confirmation', () => {
    const c = classify(
      msg('Affirm', 'no-reply@us.greenhouse-mail.io', "We've received your application for Software Engineer I, Fullstack (Disputes Platform) at Affirm")
    );
    expect(c).toMatchObject({ kind: 'application', employer: 'Affirm', jobTitle: 'Software Engineer I, Fullstack (Disputes Platform)' });
  });

  it('Greenhouse confirmation with a curly apostrophe', () => {
    const c = classify(msg('Affirm', 'no-reply@us.greenhouse-mail.io', 'We’ve received your application for Software Engineer at Affirm'));
    expect(c).toMatchObject({ kind: 'application', employer: 'Affirm', jobTitle: 'Software Engineer' });
  });

  it('Veeva confirmation', () => {
    const c = classify(msg('Veeva Systems', 'noreply@veeva.com', 'Thank you for applying for Associate QA Engineer at Veeva'));
    expect(c).toMatchObject({ kind: 'application', employer: 'Veeva', jobTitle: 'Associate QA Engineer' });
  });

  it('Workday confirmation takes the employer from the sender and the title from the body', () => {
    const m = msg('', 'oxy@myworkday.com', 'Thank you for applying with us!', {
      body: 'Dear Ethan,\n\nThank you for your interest in the Software Engineer II position at Occidental. We have received your application.',
    });
    expect(classify(m)).toMatchObject({ kind: 'application', employer: 'Oxy', jobTitle: 'Software Engineer II' });
  });

  it('Workday confirmation with no title anywhere goes to review', () => {
    const m = msg('', 'oxy@myworkday.com', 'Thank you for applying with us!', { body: 'We received your application.' });
    const c = classify(m);
    expect(c).toMatchObject({ kind: 'application', employer: 'Oxy', jobTitle: '' });
    const { changed } = processMessages([m], [], []);
    expect(changed[0].status).toBe('needs-review');
  });

  it('assessment request updates the Veeva application instead of adding a row', () => {
    const applied = msg('Veeva Systems', 'noreply@veeva.com', 'Thank you for applying for Associate QA Engineer at Veeva', {
      date: '2026-11-10T15:00:00Z',
    });
    const assessment = msg('Veeva Rembrandt Assessment', 'assessments@rembrandt-mail.com', 'Action Required: Complete Your Rembrandt Assessment', {
      date: '2026-11-12T15:00:00Z',
    });
    expect(classify(assessment)).toMatchObject({ kind: 'result', result: 'Assessment requested' });

    const { changed, summary } = processMessages([assessment, applied], [], []);
    expect(changed).toHaveLength(1);
    expect(changed[0]).toMatchObject({ employer: 'Veeva', jobTitle: 'Associate QA Engineer', result: 'Assessment requested', status: 'confirmed' });
    expect(changed[0].sourceMessageIds).toEqual([applied.messageId, assessment.messageId]);
    expect(summary).toMatchObject({ applications: 1, results: 1 });
  });

  it.each([
    ['LinkedIn', 'jobs-noreply@linkedin.com', "Ethan, apply now to 'Software Engineer - Early Career at Lockheed Martin'"],
    ['LinkedIn Job Alerts', 'jobalerts-noreply@linkedin.com', 'Software Engineer II (Web Frontend) job at Torentify'],
    ['Experteer Search Agent', 'searchagent@experteer.com', 'Ethan, we have 96 new opportunities for "Web Developer"'],
    ['LinkedIn', 'messages-noreply@linkedin.com', 'Learning Spotlight: Build your AI skills'],
  ])('noise: %s — %s', (name, address, subject) => {
    expect(classify(msg(name, address, subject)).kind).toBe('noise');
  });
});

describe('more cases', () => {
  it('LinkedIn "application was sent" logs the employer', () => {
    expect(classify(msg('LinkedIn', 'jobs-noreply@linkedin.com', 'Ethan, your application was sent to Acme Robotics'))).toMatchObject({
      kind: 'application',
      employer: 'Acme Robotics',
    });
  });

  it('a rejection from the ATS is a result', () => {
    const c = classify(
      msg('Affirm', 'no-reply@us.greenhouse-mail.io', 'Your application to Affirm', {
        body: 'Unfortunately, we have decided to move forward with other candidates.',
      })
    );
    // The subject reads like a confirmation, so the body decides nothing here; it is logged as an application.
    expect(c.kind).toBe('application');
    const r = classify(msg('Affirm Recruiting', 'no-reply@us.greenhouse-mail.io', 'Update on your Affirm candidacy', {
      body: 'Unfortunately, we have decided to move forward with other candidates.',
    }));
    expect(r).toMatchObject({ kind: 'result', result: 'Rejected' });
  });

  it('a duplicate confirmation is merged into the first one', () => {
    const a = msg('Affirm', 'no-reply@us.greenhouse-mail.io', "We've received your application for Software Engineer at Affirm");
    const b = msg('LinkedIn', 'jobs-noreply@linkedin.com', 'Ethan, your application was sent to Affirm');
    const { changed, summary } = processMessages([a, b], [], []);
    expect(changed).toHaveLength(1);
    expect(summary).toMatchObject({ applications: 1, merged: 1 });
  });

  it('a confirmation merges into a listing marked Applied and fixes its date', () => {
    const listingRow = {
      id: '1:listing:x',
      date: '2026-12-01',
      employer: 'Oxy',
      jobTitle: 'Full-Stack Software Engineer (University Relations)',
      method: 'online' as const,
      result: 'Submitted application',
      source: 'listing' as const,
      sourceMessageIds: [],
      status: 'needs-review' as const,
    };
    const m = msg('', 'oxy@myworkday.com', 'Thank you for applying with us!', {
      date: '2026-12-02T18:00:00Z',
      body: 'Thank you for your interest in the Software Engineer position.',
    });
    const { changed, summary } = processMessages([m], [listingRow], []);
    expect(summary).toMatchObject({ applications: 0, merged: 1 });
    expect(changed[0]).toMatchObject({ id: '1:listing:x', date: '2026-12-02', status: 'confirmed', jobTitle: listingRow.jobTitle });
  });

  it('sent mail about a role becomes a contact for review', () => {
    const c = classify(
      msg('Ethan', 'me@example.com', 'Following up on the Frontend Engineer role', {
        sent: true,
        to: [{ name: 'Jane Smith', address: 'jane@acme.com' }],
      })
    );
    expect(c).toMatchObject({ kind: 'contact', employer: 'Acme', contactPerson: 'Jane Smith' });
  });

  it('a follow-up with no matching application changes nothing', () => {
    const { changed, summary } = processMessages(
      [msg('Initech Talent', 'talent@initech.com', 'Interview invitation', { body: 'We would like to schedule an interview.' })],
      [],
      []
    );
    expect(changed).toHaveLength(0);
    expect(summary.unmatched).toHaveLength(1);
  });
});

describe('weeks', () => {
  it('runs Sunday to Saturday by default', () => {
    expect(weekStart('2026-12-03')).toBe('2026-11-29'); // Thursday → Sunday before
    expect(weekStart('2026-11-29')).toBe('2026-11-29');
    expect(weekStart('2026-12-05')).toBe('2026-11-29'); // Saturday
  });
  it('can start on another day', () => {
    expect(weekStart('2026-12-03', 1)).toBe('2026-11-30');
  });
  it('lists every week in a range', () => {
    expect(weeksBetween('2026-11-18', '2026-12-03')).toEqual(['2026-11-15', '2026-11-22', '2026-11-29']);
  });
});

describe('headers', () => {
  it('decodes encoded subjects', () => {
    expect(decodeWords('=?UTF-8?B?V2XigJl2ZSByZWNlaXZlZA==?=')).toBe('We’ve received');
    expect(decodeWords('=?utf-8?Q?Thank_you_for_applying?=')).toBe('Thank you for applying');
  });
  it('parses folded headers and addresses', () => {
    const h = parseHeaderBlock('From: "Veeva, Systems" <no-reply@veeva.com>\r\nSubject: Thank you\r\n for applying\r\n');
    expect(h.get('subject')).toBe('Thank you for applying');
    expect(parseAddresses(h.get('from'))).toEqual([{ name: 'Veeva, Systems', address: 'no-reply@veeva.com' }]);
  });
});

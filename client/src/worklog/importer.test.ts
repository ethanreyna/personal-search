import { describe, expect, it } from 'vitest';
import { importFiles } from './importer';
import type { LogSettings } from './types';

const eml = (name: string, headers: Record<string, string>, body: string) =>
  new File(
    [
      Object.entries(headers)
        .map(([k, v]) => `${k}: ${v}`)
        .join('\r\n') + `\r\nMIME-Version: 1.0\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n${body}`,
    ],
    name
  );

const ME = 'ethan@proton.me';
const files = [
  eml(
    'a.eml',
    {
      'Message-ID': '<greenhouse-1@x>',
      Date: 'Wed, 18 Nov 2026 10:00:00 -0600',
      From: 'Affirm <no-reply@us.greenhouse-mail.io>',
      To: ME,
      Subject: '=?UTF-8?B?V2XigJl2ZSByZWNlaXZlZCB5b3VyIGFwcGxpY2F0aW9uIGZvciBTb2Z0d2FyZSBFbmdpbmVlciBhdCBBZmZpcm0=?=',
    },
    'Thanks!'
  ),
  eml(
    'b.eml',
    { 'Message-ID': '<wd-1@x>', Date: 'Thu, 19 Nov 2026 09:00:00 -0600', From: 'oxy@myworkday.com', To: ME, Subject: 'Thank you for applying with us!' },
    'Thank you for your interest in the Data Engineer position. We received your application.'
  ),
  eml(
    'c.eml',
    {
      'Message-ID': '<sent-1@x>',
      Date: 'Fri, 20 Nov 2026 12:00:00 -0600',
      From: `Ethan <${ME}>`,
      To: 'Jane Smith <jane@acme.com>',
      Subject: 'Frontend Engineer role',
    },
    'Hi Jane, attached is my resume for the Frontend Engineer opening.'
  ),
  eml(
    'd.eml',
    { 'Message-ID': '<alert-1@x>', Date: 'Fri, 20 Nov 2026 12:00:00 -0600', From: 'LinkedIn Job Alerts <jobalerts-noreply@linkedin.com>', To: ME, Subject: 'Software Engineer job at Torentify' },
    'x'
  ),
  eml(
    'e.eml',
    { 'Message-ID': '<old-1@x>', Date: 'Mon, 02 Nov 2026 12:00:00 -0600', From: 'Affirm <no-reply@us.greenhouse-mail.io>', To: ME, Subject: "We've received your application for QA at Affirm" },
    'x'
  ),
];

const settings: LogSettings = { claimStartDate: '2026-11-15', requiredPerWeek: 5, weekStartsOn: 0, name: '', myAddresses: [] };

describe('importFiles', () => {
  it('reads an export folder end to end', async () => {
    const out = await importFiles(files, [], [], settings, () => {});
    expect(out.detectedAddress).toBe(ME);
    expect(out.summary).toMatchObject({ files: 5, beforeClaim: 1, applications: 2, contacts: 1, ignored: 1 });
    const byEmployer = Object.fromEntries(out.changed.map((a) => [a.employer, a]));
    expect(byEmployer.Affirm).toMatchObject({ jobTitle: 'Software Engineer', date: '2026-11-18', status: 'confirmed' });
    expect(byEmployer.Oxy).toMatchObject({ jobTitle: 'Data Engineer', status: 'needs-review' });
    expect(byEmployer.Acme).toMatchObject({ contactPerson: 'Jane Smith', method: 'email', status: 'needs-review' });

    // Importing the same folder again adds nothing.
    const again = await importFiles(files, out.changed, [], { ...settings, myAddresses: [ME] }, () => {});
    expect(again.changed).toHaveLength(0);
    expect(again.summary.alreadyImported).toBe(3);
  });
});

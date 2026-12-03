// Rules for sorting imported email into TWC log entries. Edit freely: the
// tests in classify.test.ts cover the cases that must keep working.

/** Senders that only ever send alerts, digests or marketing. Matched against "Name <address>". */
export const NOISE_SENDERS: RegExp[] = [
  /jobalerts-noreply@linkedin\.com/i,
  /\bjob alerts?\b/i,
  /\bsearch agent\b/i,
  /experteer/i,
  /\bnewsletter\b/i,
  /learning@linkedin\.com/i,
  /jobs-listings@linkedin\.com/i,
  /@(?:mail\.)?ziprecruiter\.com/i,
  /glassdoor/i,
  /alert@indeed\.com/i,
];

/** Subjects that are alerts or suggestions, not something you did. Checked after the application phrases. */
export const NOISE_SUBJECTS: RegExp[] = [
  /\bapply now\b/i,
  /\b\d+\+? new (?:opportunities|jobs|roles|matches|openings)\b/i,
  /\bnew (?:opportunities|jobs|roles) for\b/i,
  /learning spotlight/i,
  /\bjobs? (?:for you|you might like|you may be interested in|alert)\b/i,
  /\b(?:recommended|suggested|similar) (?:jobs|roles|for you)\b/i,
  /\bis hiring\b/i,
  /\bjob at\b/i,
  /\bweekly (?:digest|roundup)\b/i,
  /\bwebinar\b/i,
];

/** Applicant tracking systems. Mail from these about an application counts even without a known phrase. */
export const ATS_DOMAINS: RegExp[] = [
  /greenhouse-mail\.io$/i,
  /greenhouse\.io$/i,
  /myworkday\.com$/i,
  /myworkdayjobs\.com$/i,
  /lever\.co$/i,
  /ashbyhq\.com$/i,
  /icims\.com$/i,
  /smartrecruiters\.com$/i,
  /jobvite\.com$/i,
  /workablemail\.com$/i,
  /workable\.com$/i,
  /bamboohr\.com$/i,
  /taleo\.net$/i,
  /oracle(?:cloud)?\.com$/i,
  /successfactors\.com$/i,
  /jazzhr\.com$/i,
  /applytojob\.com$/i,
  /rippling\.com$/i,
  /dover\.com$/i,
];

/**
 * Subject patterns for an application confirmation, in order. Named groups
 * `title` and `company` are what gets logged; either may be missing.
 */
export const APPLICATION_SUBJECTS: RegExp[] = [
  /(?:we've|we have) received your application (?:for|to) (?:the )?(?<title>.+?) (?:position |role |job )?(?:at|with) (?<company>.+)$/i,
  /thanks? (?:you )?for applying (?:for|to) (?:the )?(?<title>.+?) (?:position |role |job |opening )?(?:at|with) (?<company>.+)$/i,
  /your application (?:for|to) (?:the )?(?<title>.+?) (?:position |role |job )?(?:at|with) (?<company>.+)$/i,
  /application (?:received|submitted|confirmation)\s*(?:[:\-–—|]|for)\s*(?<title>.+?)(?: at (?<company>.+))?$/i,
  /your application was sent to (?<company>.+)$/i,
  /^indeed application:\s*(?<title>.+)$/i,
  /thanks? (?:you )?for applying (?:to|with|at) (?<company>.+)$/i,
  /thanks? (?:you )?for (?:your )?(?:applying|application)\b/i,
  /(?:we've|we have) received your application(?: (?:for|to) (?<company>.+))?/i,
  /\bapplication (?:received|submitted)\b/i,
  /\byour application (?:to|for|with)\b/i,
];

/** Places a job title is usually stated in a confirmation body, for when the subject doesn't say. */
export const BODY_TITLE_PATTERNS: RegExp[] = [
  /(?:application|applying|applied) (?:for|to) (?:the |our )?(?<title>[A-Z][^\n.!?]{2,80}?) (?:position|role|opening|job|opportunity)\b/,
  /interest in (?:the |our )?(?<title>[A-Z][^\n.!?]{2,80}?) (?:position|role|opening|job|opportunity)\b/,
  /for the position of (?<title>[^\n.!?]{3,80})/i,
  /\b(?:job title|position|role)\s*:\s*(?<title>[^\n]{3,80})/i,
];

/** What a follow-up email means for the application it belongs to. First match wins. */
export const RESULT_SIGNALS: Array<{ re: RegExp; result: string }> = [
  { re: /\b(?:offer letter|offer of employment|pleased to offer|extend (?:you )?an offer)\b/i, result: 'Offer received' },
  {
    re: /\b(?:unfortunately|other candidates|not (?:to )?(?:move|moving) forward|decided not to|no longer (?:being )?consider|position has been filled|regret to inform)/i,
    result: 'Rejected',
  },
  { re: /\b(?:assessment|coding challenge|take[- ]home|hackerrank|codesignal|codility|skills test)\b/i, result: 'Assessment requested' },
  { re: /\b(?:interview|phone screen|schedule (?:a )?(?:call|time|chat)|your availability)\b/i, result: 'Interview requested' },
];

/** A reply about a role, used for recruiter replies and for sent mail that counts as a contact. */
export const JOB_WORDS = /\b(?:resume|cv|position|role|opening|application|applied|opportunit(?:y|ies)|interview|recruit(?:er|ing)|hiring|candidate|candidacy)\b/i;

/** Sender names that say nothing about the employer. */
export const GENERIC_SENDER_NAMES =
  /^(?:no-?reply|do-?not-?reply|notifications?|greenhouse|workday|lever|ashby|icims|smartrecruiters|jobvite|workable|bamboohr|taleo|linkedin|indeed|careers?|jobs?|recruiting|talent( acquisition)?|hiring( team)?|hr|team|support|mailer-daemon)$/i;

/** Mailbox names (the part before @) that say nothing about the employer. */
export const GENERIC_LOCAL_PARTS =
  /^(?:no-?reply|do-?not-?reply|noreply|notifications?|workday|careers?|jobs?|talent|recruiting|hr|hiring|apply|applications?|candidates?|mailer|system|info|support|wd\d*)$/i;

/** Webmail domains: a contact at one of these says nothing about the employer. */
export const FREEMAIL = /^(?:gmail|googlemail|yahoo|outlook|hotmail|live|icloud|me|aol|proton|protonmail|pm|gmx)\./i;

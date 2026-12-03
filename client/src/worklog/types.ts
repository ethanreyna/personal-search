export const METHODS = ['online', 'email', 'in-person', 'phone', 'job-fair', 'workforce-office', 'other'] as const;
export type Method = (typeof METHODS)[number];

export const METHOD_LABELS: Record<Method, string> = {
  online: 'Online',
  email: 'Email',
  'in-person': 'In person',
  phone: 'Phone',
  'job-fair': 'Job fair',
  'workforce-office': 'Workforce Solutions office',
  other: 'Other',
};

export type ActivityStatus = 'needs-review' | 'confirmed' | 'rejected';

export interface Activity {
  id: string;
  date: string;
  employer: string;
  employerAddress?: string | null;
  employerWebsite?: string | null;
  contactPerson?: string | null;
  jobTitle: string;
  method: Method;
  result: string;
  source: 'email-import' | 'manual' | 'listing';
  sourceMessageIds: string[];
  evidence?: string | null;
  confidence?: number | null;
  status: ActivityStatus;
  listingId?: string | null;
}

export interface Company {
  name: string;
  address?: string | null;
  website?: string | null;
}

export interface LogSettings {
  claimStartDate: string | null;
  requiredPerWeek: number;
  weekStartsOn: number;
  name: string;
  myAddresses: string[];
}

export interface LogData {
  settings: LogSettings;
  activities: Activity[];
  companies: Company[];
}

/** One email, as read from the export. The body is only filled in for likely matches. */
export interface MailMessage {
  messageId: string;
  /** ISO timestamp. */
  date: string;
  fromName: string;
  fromAddress: string;
  to: Array<{ name: string; address: string }>;
  subject: string;
  body?: string;
  sent: boolean;
}

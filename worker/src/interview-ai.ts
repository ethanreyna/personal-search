// Claude for interview prep: question sets for one job, and feedback on a
// typed answer. Both lean on the account's profile document so questions and
// feedback point at real experience; neither may invent any.
import Anthropic from '@anthropic-ai/sdk';
import type { Env, ProfileDocument } from './sources/types';

export const CATEGORIES = ['behavioral', 'technical', 'experience', 'role', 'motivation'] as const;
export type Category = (typeof CATEGORIES)[number];

export interface Question {
  id: string;
  category: Category;
  question: string;
  /** What the interviewer is trying to learn. */
  why: string;
  /** What a strong answer covers. */
  points: string[];
  /** Which real experience from the profile to draw on, or "". */
  drawOn: string;
}

export interface QuestionSet {
  summary: string;
  questions: Question[];
  brushUp: Array<{ topic: string; why: string }>;
  toAsk: string[];
}

export interface Feedback {
  score: number;
  headline: string;
  strengths: string[];
  gaps: string[];
  structure: string;
  outline: string[];
  followUp: string;
}

const SET_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['summary', 'questions', 'brush_up', 'questions_to_ask'],
  properties: {
    summary: { type: 'string' },
    questions: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['category', 'question', 'why', 'points', 'draw_on'],
        properties: {
          category: { type: 'string', enum: [...CATEGORIES] },
          question: { type: 'string' },
          why: { type: 'string' },
          points: { type: 'array', items: { type: 'string' } },
          draw_on: { type: 'string' },
        },
      },
    },
    brush_up: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['topic', 'why'],
        properties: { topic: { type: 'string' }, why: { type: 'string' } },
      },
    },
    questions_to_ask: { type: 'array', items: { type: 'string' } },
  },
};

const SET_SYSTEM = `You help a software engineer prepare for interviews for one specific job. You get the job (title, company, and the posting when there is one) and the candidate's profile document: their real work history, skills and education.

Write the questions this company's interviewers are most likely to ask this candidate for this job:
- 12 to 14 questions in total, roughly: 4 behavioral (teamwork, conflict, failure, ownership, ambiguity), 4 technical tied to the stack and problems in the posting, 2 or 3 "experience" deep-dives into specific claims in the profile (an interviewer reading the resume would ask "tell me more about..."), 1 or 2 "role" questions about how they'd approach this job's actual work, and 1 or 2 "motivation" questions (why this company, why this role, why now).
- Where the posting lists requirements the profile doesn't show, include a question that probes the gap, because interviewers will.
- question: phrased the way an interviewer would say it out loud.
- why: one sentence on what the interviewer wants to learn.
- points: 3 to 5 short bullets a strong answer covers. For technical questions, the concepts and trade-offs to mention.
- draw_on: for behavioral, experience, role and motivation questions, name the specific job and project or bullet from the profile that would make the best story, in a few words (e.g. "Onit: the workflow engine migration"). Only real items from the profile. "" when nothing fits or for pure technical questions.

summary: two or three sentences on what this job emphasizes and where the candidate is strong or thin for it.

brush_up: 3 to 6 technical topics worth reviewing before the interview, each with a short reason tied to the posting.

questions_to_ask: 4 or 5 thoughtful questions the candidate could ask the interviewers, specific to this job.

When there is no posting, work from the title, the company if given, and typical interviews for that kind of role. Never invent facts about the candidate or claim knowledge of the company you don't have. Plain text throughout, no markdown.`;

const FEEDBACK_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['score', 'headline', 'strengths', 'gaps', 'structure', 'outline', 'follow_up'],
  properties: {
    score: { type: 'integer', enum: [1, 2, 3, 4, 5] },
    headline: { type: 'string' },
    strengths: { type: 'array', items: { type: 'string' } },
    gaps: { type: 'array', items: { type: 'string' } },
    structure: { type: 'string' },
    outline: { type: 'array', items: { type: 'string' } },
    follow_up: { type: 'string' },
  },
};

const FEEDBACK_SYSTEM = `You are an experienced interviewer giving a candidate honest, specific feedback on one typed practice answer. You get the job, the question, what a strong answer covers, the candidate's profile document, and their answer.

- score: 1 (would hurt the candidacy) to 5 (would stand out). Be calibrated, not kind: a vague or generic answer is a 2 even if nothing in it is wrong.
- headline: one sentence verdict.
- strengths: up to 3 specific things that work, quoting or pointing at their words.
- gaps: up to 4 specific things missing or weak: no concrete example, no result or number, unclear personal role ("we" everywhere), rambling, technical inaccuracies, missing trade-offs, not answering the question asked.
- structure: one or two sentences on structure. For behavioral and experience questions judge it against situation, task, action, result; for technical ones, against clarity and depth.
- outline: 3 to 6 bullets for a stronger version of this answer, in order, built only from facts in their answer and their profile document. Where a number or detail would help but isn't known, say "[add the number]" rather than inventing one.
- follow_up: the follow-up question an interviewer would most likely ask after this answer.

Never invent experience, projects, numbers or employers. Plain text, no markdown.`;

function client(env: Env) {
  if (!env.ANTHROPIC_API_KEY) throw new Error('ANTHROPIC_API_KEY is not set');
  return new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
}

function textOf(response: Anthropic.Beta.BetaMessage): string {
  if (response.stop_reason === 'refusal') throw new Error('The model declined this one');
  if (response.stop_reason === 'max_tokens') throw new Error('The response was cut off; try again');
  return response.content
    .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === 'text')
    .map((b) => b.text)
    .join('');
}

function parseOut(s: string): any {
  try {
    return JSON.parse(s);
  } catch {
    throw new Error('Claude returned something unreadable; try again');
  }
}

/** The profile as plain text for a prompt. */
export function profileText(doc: ProfileDocument | undefined): string {
  if (!doc) return '(No profile document saved. Work from the job alone and keep draw_on empty.)';
  const lines: string[] = [];
  for (const e of doc.experience ?? []) {
    lines.push(`${e.title}, ${e.company} (${e.dates})`);
    for (const b of e.bullets ?? []) lines.push(`- ${b}`);
  }
  if (doc.skills?.length) lines.push('', 'Skills:', ...doc.skills.map((s) => `- ${s.label}: ${s.items.join(', ')}`));
  if (doc.education?.length) lines.push('', 'Education:', ...doc.education.map((e) => `- ${e.school}, ${e.detail} (${e.date})`));
  if (doc.extraFacts?.length) lines.push('', 'Other facts:', ...doc.extraFacts.map((f) => `- ${f}`));
  return lines.join('\n').slice(0, 15000);
}

export interface Job {
  title: string;
  company: string;
  description: string;
}

function jobText(job: Job): string {
  return [
    `Job title: ${job.title}`,
    job.company ? `Company: ${job.company}` : 'Company: not given',
    job.description ? `Posting:\n${job.description.slice(0, 14000)}` : 'No posting text available.',
  ].join('\n');
}

export async function generateQuestionSet(env: Env, job: Job, doc: ProfileDocument | undefined, targets: string[]): Promise<QuestionSet> {
  const user = [
    jobText(job),
    '',
    targets.length ? `Roles the candidate is targeting in general: ${targets.join(', ')}` : '',
    '',
    'Candidate profile:',
    profileText(doc),
  ].join('\n');

  const response = await client(env).beta.messages.create({
    model: 'claude-opus-5-5',
    max_tokens: 16000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'medium', format: { type: 'json_schema', schema: SET_SCHEMA as any } },
    system: SET_SYSTEM,
    messages: [{ role: 'user', content: user }],
  });
  const out = parseOut(textOf(response));
  const questions: Question[] = (out.questions ?? []).slice(0, 20).map((q: any, i: number) => ({
    id: `q${i + 1}`,
    category: CATEGORIES.includes(q.category) ? q.category : 'technical',
    question: String(q.question ?? '').slice(0, 1000),
    why: String(q.why ?? '').slice(0, 500),
    points: (q.points ?? []).map(String).slice(0, 8),
    drawOn: String(q.draw_on ?? '').slice(0, 300),
  }));
  if (questions.length < 3) throw new Error('Claude returned too few questions; try again');
  return {
    summary: String(out.summary ?? '').slice(0, 2000),
    questions,
    brushUp: (out.brush_up ?? []).slice(0, 8).map((b: any) => ({ topic: String(b.topic ?? ''), why: String(b.why ?? '') })),
    toAsk: (out.questions_to_ask ?? []).map(String).slice(0, 8),
  };
}

export async function answerFeedback(
  env: Env,
  input: { job: Job; question: string; points: string[]; category: string; answer: string; seconds: number | null },
  doc: ProfileDocument | undefined
): Promise<Feedback> {
  const user = [
    jobText({ ...input.job, description: input.job.description.slice(0, 6000) }),
    '',
    `Question (${input.category}): ${input.question}`,
    input.points.length ? `A strong answer covers:\n${input.points.map((p) => `- ${p}`).join('\n')}` : '',
    input.seconds ? `The candidate took ${Math.round(input.seconds)} seconds to type it.` : '',
    '',
    'Candidate profile:',
    profileText(doc),
    '',
    'The answer:',
    input.answer.slice(0, 12000),
  ].join('\n');

  const response = await client(env).beta.messages.create({
    model: 'claude-opus-5-5',
    max_tokens: 8000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'low', format: { type: 'json_schema', schema: FEEDBACK_SCHEMA as any } },
    system: FEEDBACK_SYSTEM,
    messages: [{ role: 'user', content: user }],
  });
  const out = parseOut(textOf(response));
  return {
    score: Math.max(1, Math.min(5, Math.round(Number(out.score) || 1))),
    headline: String(out.headline ?? ''),
    strengths: (out.strengths ?? []).map(String),
    gaps: (out.gaps ?? []).map(String),
    structure: String(out.structure ?? ''),
    outline: (out.outline ?? []).map(String),
    followUp: String(out.follow_up ?? ''),
  };
}
